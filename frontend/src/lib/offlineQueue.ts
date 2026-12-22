/**
 * Saves that couldn't reach the server, kept in IndexedDB so they survive a reload or a
 * closed tab. One entry per sheet: the latest content and the revision it was based on.
 * Every function is a quiet no-op where IndexedDB is unavailable (private modes, old
 * browsers): the in-memory retry in SaveController still works there.
 */
import type { SheetContent } from "@/types/sheet";

export interface QueuedSave {
  sheetId: string;
  mapId: string;
  content: SheetContent;
  /** The server revision this content was edited from. */
  revision: number;
  queuedAt: number;
}

const DB_NAME = "mindforge";
const STORE = "pendingSaves";
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE, { keyPath: "sheetId" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const req = action(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function queueSave(entry: Omit<QueuedSave, "queuedAt">): Promise<void> {
  // Store a plain copy: the content may be a frozen Immer object.
  const content = JSON.parse(JSON.stringify(entry.content)) as SheetContent;
  await run("readwrite", (s) => s.put({ ...entry, content, queuedAt: Date.now() }));
}

export function getQueued(sheetId: string): Promise<QueuedSave | undefined> {
  return run<QueuedSave | undefined>("readonly", (s) => s.get(sheetId));
}

export async function allQueued(): Promise<QueuedSave[]> {
  return (await run<QueuedSave[]>("readonly", (s) => s.getAll())) ?? [];
}

export async function clearQueued(sheetId: string): Promise<void> {
  await run("readwrite", (s) => s.delete(sheetId));
}

/** For tests: forget the open connection so a fresh fake IndexedDB is used. */
export function resetOfflineQueueForTests(): void {
  dbPromise = null;
}
