/**
 * The live editing socket for one map: joins its room, relays this tab's cursor and
 * selection, and reports others' saves and sheet changes. Reconnects with backoff.
 */
import { useLiveStore, type Peer } from "./liveStore";

export interface LiveHandlers {
  /** Someone else saved a sheet of this map. */
  onSaved: (sheetId: string, revision: number) => void;
  /** Sheets were added, renamed, reordered or deleted. */
  onSheets: () => void;
  /** Who the map is shared with changed. */
  onMembers: () => void;
  /** This user lost access to the map. */
  onRemoved: (reason: string) => void;
  /** After reconnecting: catch up on anything missed. */
  onReconnect: () => void;
}

export interface Presence {
  sheetId: string | null;
  cursor: { x: number; y: number } | null;
  selection: string[];
  editing: string | null;
}

const PRESENCE_MS = 60;
const PING_MS = 25_000;
const MAX_BACKOFF = 15_000;

type Message =
  | { type: "welcome"; clientId: string; self: Peer; peers: Peer[] }
  | { type: "join"; peer: Peer }
  | { type: "leave"; clientId: string }
  | ({ type: "presence"; clientId: string } & Partial<Presence>)
  | { type: "saved"; sheetId: string; revision: number }
  | { type: "sheets" }
  | { type: "members" }
  | { type: "removed"; reason: string }
  | { type: "pong" };

export class LiveConnection {
  private ws: WebSocket | null = null;
  private closed = false;
  private attempts = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  private presence: Presence = { sheetId: null, cursor: null, selection: [], editing: null };
  private sentPresence = "";
  private everConnected = false;

  constructor(
    private readonly mapId: string,
    private readonly handlers: LiveHandlers,
  ) {
    this.connect();
  }

  /** Merge into this tab's presence; sent at most every PRESENCE_MS. */
  setPresence(patch: Partial<Presence>): void {
    this.presence = { ...this.presence, ...patch };
    if (this.presenceTimer) return;
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null;
      this.sendPresence();
    }, PRESENCE_MS);
  }

  close(): void {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    this.ws?.close();
    this.ws = null;
    useLiveStore.getState().reset();
  }

  private connect(): void {
    if (typeof WebSocket === "undefined") return;
    const store = useLiveStore.getState();
    store.setStatus(this.everConnected ? "reconnecting" : "connecting");
    const scheme = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${scheme}://${window.location.host}/api/maps/${this.mapId}/live`);
    this.ws = ws;
    ws.onmessage = (event) => this.receive(event.data);
    ws.onclose = (event) => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      if (this.ws === ws) this.ws = null;
      if (this.closed) return;
      // 4403/4404: no access (any more); 4401: signed out. Don't keep knocking.
      if (event.code === 4403 || event.code === 4404 || event.code === 4401) {
        useLiveStore.getState().reset();
        return;
      }
      useLiveStore.getState().setStatus("reconnecting");
      const wait = Math.min(MAX_BACKOFF, 1000 * 2 ** this.attempts);
      this.attempts += 1;
      this.retryTimer = setTimeout(() => this.connect(), wait);
    };
  }

  private receive(raw: unknown): void {
    if (typeof raw !== "string") return;
    let msg: Message;
    try {
      msg = JSON.parse(raw) as Message;
    } catch {
      return;
    }
    const store = useLiveStore.getState();
    switch (msg.type) {
      case "welcome": {
        const reconnect = this.everConnected;
        this.everConnected = true;
        this.attempts = 0;
        store.welcome(msg.clientId, msg.self, msg.peers);
        this.sentPresence = "";
        this.sendPresence();
        this.pingTimer = setInterval(() => this.send({ type: "ping" }), PING_MS);
        if (reconnect) this.handlers.onReconnect();
        break;
      }
      case "join":
        store.upsert(msg.peer);
        break;
      case "leave":
        store.remove(msg.clientId);
        break;
      case "presence": {
        const { type: _type, ...rest } = msg;
        store.upsert(rest);
        break;
      }
      case "saved":
        this.handlers.onSaved(msg.sheetId, msg.revision);
        break;
      case "sheets":
        this.handlers.onSheets();
        break;
      case "members":
        this.handlers.onMembers();
        break;
      case "removed":
        this.closed = true;
        this.handlers.onRemoved(msg.reason);
        break;
      default:
        break;
    }
  }

  private sendPresence(): void {
    const body = JSON.stringify({ type: "presence", ...this.presence });
    if (body === this.sentPresence) return;
    if (this.send(body)) this.sentPresence = body;
  }

  private send(message: string | object): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(typeof message === "string" ? message : JSON.stringify(message));
    return true;
  }
}

/** The open map's connection, for the canvas to report cursor moves. */
let current: LiveConnection | null = null;
export const setCurrentConnection = (c: LiveConnection | null) => {
  current = c;
};
export const reportPresence = (patch: Partial<Presence>) => current?.setPresence(patch);
