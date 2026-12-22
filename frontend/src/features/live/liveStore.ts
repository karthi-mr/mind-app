/** Who else has the open map, where their cursors are, and this tab's live connection. */
import { create } from "zustand";
import type { MapRole } from "@/types/api";

export interface Peer {
  clientId: string;
  userId: string;
  name: string;
  color: string;
  role: MapRole;
  sheetId?: string | null;
  cursor?: { x: number; y: number } | null;
  selection?: string[];
  editing?: string | null;
}

export type LiveStatus = "off" | "connecting" | "live" | "reconnecting";

interface LiveState {
  status: LiveStatus;
  clientId: string | null;
  self: Peer | null;
  peers: Record<string, Peer>;
  setStatus: (status: LiveStatus) => void;
  welcome: (clientId: string, self: Peer, peers: Peer[]) => void;
  upsert: (peer: Partial<Peer> & { clientId: string }) => void;
  remove: (clientId: string) => void;
  reset: () => void;
}

export const useLiveStore = create<LiveState>()((set) => ({
  status: "off",
  clientId: null,
  self: null,
  peers: {},
  setStatus: (status) => set({ status }),
  welcome: (clientId, self, peers) =>
    set({
      status: "live",
      clientId,
      self,
      peers: Object.fromEntries(peers.map((p) => [p.clientId, p])),
    }),
  upsert: (peer) =>
    set((s) => {
      const prev = s.peers[peer.clientId];
      if (!prev && !peer.userId) return s; // presence for someone we never saw join
      return { peers: { ...s.peers, [peer.clientId]: { ...prev, ...peer } as Peer } };
    }),
  remove: (clientId) =>
    set((s) => {
      const peers = { ...s.peers };
      delete peers[clientId];
      return { peers };
    }),
  reset: () => set({ status: "off", clientId: null, self: null, peers: {} }),
}));

/** This tab's id in the room, sent with saves so the server doesn't echo them back. */
export const liveClientId = (): string | null => useLiveStore.getState().clientId;

/** Everyone else, one entry per person (several tabs of one person count once). */
export function distinctPeople(peers: Record<string, Peer>, selfUserId?: string): Peer[] {
  const seen = new Map<string, Peer>();
  for (const p of Object.values(peers)) {
    if (p.userId === selfUserId) continue;
    if (!seen.has(p.userId)) seen.set(p.userId, p);
  }
  return [...seen.values()];
}
