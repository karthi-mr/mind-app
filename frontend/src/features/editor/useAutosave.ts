import { useCallback, useEffect, useRef, useState } from "react";
import { getSheet, saveSheet } from "@/api/sheets";
import { liveClientId, useLiveStore } from "@/features/live/liveStore";
import { mergeSheets } from "@/features/live/merge";
import { useDocStore } from "@/store/documentStore";
import type { SheetContent, SheetResponse } from "@/types/sheet";
import { clearQueued, queueSave } from "@/lib/offlineQueue";
import { flushQueuedSaves } from "./offlineSync";
import { AUTOSAVE_DELAY, SaveController, type SaveStatus } from "./saveController";

/** How often, at most, the open sheet is written to the offline queue while offline. */
const QUEUE_THROTTLE_MS = 500;
/** Save sooner while others have the map open, so they see changes quickly. */
const LIVE_DELAY_MS = 400;

export interface AutosaveState {
  status: SaveStatus;
  error: string | null;
  reloadFromServer: () => Promise<void>;
  keepMine: () => Promise<void>;
  /** Save pending edits and wait; true when everything is saved. */
  saveNow: () => Promise<boolean>;
  /** Someone else saved this sheet: fetch it and merge it with any edits of ours. */
  syncRemote: (revision: number) => Promise<void>;
}

/** Wires the document store to a SaveController for the open sheet. */
export function useAutosave(sheetId: string | null): AutosaveState {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<SaveController | null>(null);
  /** Bring in the server's copy of this sheet; false when it can't be merged safely. */
  const mergeRef = useRef<((fresh: SheetResponse) => boolean) | null>(null);
  /** After a reload: the loaded copy is the new base for merging. */
  const rebaseRef = useRef<((content: SheetContent, revision: number) => void) | null>(null);

  useEffect(() => {
    if (!sheetId) return;
    let queueTimer: ReturnType<typeof setTimeout> | null = null;
    // Keep the latest unsaved content in IndexedDB while the server can't be reached.
    const queueLatest = () => {
      if (queueTimer) return;
      queueTimer = setTimeout(() => {
        queueTimer = null;
        const s = useDocStore.getState();
        if (s.sheet && s.sheetId === sheetId && s.mapId) {
          void queueSave({ sheetId, mapId: s.mapId, content: s.sheet, revision: s.revision });
        }
      }, QUEUE_THROTTLE_MS);
    };
    // The content and revision last in sync with the server: the base for merging.
    const start = useDocStore.getState();
    let base: { content: SheetContent; revision: number } | null =
      start.sheet && start.sheetId === sheetId
        ? { content: start.sheet, revision: start.revision }
        : null;
    const mergeIn = (fresh: SheetResponse): boolean => {
      const doc = useDocStore.getState();
      if (doc.sheetId !== sheetId || !doc.sheet) return false;
      if (fresh.revision <= doc.revision) return true; // nothing new
      // Edits restored from an older revision (offline): let the user choose instead.
      if (!base || base.revision !== doc.revision) return false;
      const dirty = ctl.hasUnsavedChanges();
      const merged = dirty ? mergeSheets(base.content, doc.sheet, fresh.content) : fresh.content;
      base = { content: fresh.content, revision: fresh.revision };
      doc.applyRemote(merged, fresh.revision, dirty);
      if (!dirty) ctl.markSynced(useDocStore.getState().changeId);
      return true;
    };
    mergeRef.current = mergeIn;
    rebaseRef.current = (content, revision) => {
      base = { content, revision };
    };
    const ctl = new SaveController(
      {
        snapshot: () => {
          const s = useDocStore.getState();
          return s.sheet && s.sheetId === sheetId
            ? { content: s.sheet, revision: s.revision, changeId: s.changeId }
            : null;
        },
        save: (content, revision) => saveSheet(sheetId, content, revision, liveClientId()),
        onConflict: async () => mergeIn(await getSheet(sheetId)),
        onSaved: (revision, content) => {
          base = { content, revision };
          // A late save (after switching sheets) must not touch the new sheet's revision.
          if (useDocStore.getState().sheetId === sheetId)
            useDocStore.getState().setRevision(revision);
          if (queueTimer) clearTimeout(queueTimer);
          queueTimer = null;
          void clearQueued(sheetId);
        },
        onStatus: (next, err) => {
          setStatus(next);
          setError(err ?? null);
          if (next === "offline") queueLatest();
        },
      },
      useDocStore.getState().changeId,
    );
    controller.current = ctl;
    setStatus("idle");
    const pace = (count: number) => ctl.setDelay(count > 0 ? LIVE_DELAY_MS : AUTOSAVE_DELAY);
    pace(Object.keys(useLiveStore.getState().peers).length);
    const unwatchPeers = useLiveStore.subscribe((live, prev) => {
      if (live.peers !== prev.peers) pace(Object.keys(live.peers).length);
    });

    let lastChange = useDocStore.getState().changeId;
    const unsubscribe = useDocStore.subscribe((state) => {
      if (state.changeId !== lastChange) {
        lastChange = state.changeId;
        ctl.notifyChange();
        if (ctl.currentStatus === "offline") queueLatest();
      }
    });
    const onOnline = () => {
      ctl.retryNow();
      void flushQueuedSaves(sheetId);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (ctl.hasUnsavedChanges()) {
        void ctl.flush();
        e.preventDefault();
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      unsubscribe();
      unwatchPeers();
      mergeRef.current = null;
      rebaseRef.current = null;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onBeforeUnload);
      // Leaving the editor (in-app navigation): push any pending edit before letting go.
      if (ctl.hasUnsavedChanges() && ctl.currentStatus !== "conflict") void ctl.flush();
      ctl.dispose();
      if (queueTimer) clearTimeout(queueTimer);
      controller.current = null;
    };
  }, [sheetId]);

  const reloadFromServer = useCallback(async () => {
    if (!sheetId) return;
    const fresh = await getSheet(sheetId);
    const doc = useDocStore.getState();
    doc.load({ mapId: fresh.map_id, sheetId, sheet: fresh.content, revision: fresh.revision });
    controller.current?.markSynced(useDocStore.getState().changeId);
    // A fresh load is in sync again: live merges can resume from it.
    rebaseRef.current?.(fresh.content, fresh.revision);
  }, [sheetId]);

  const keepMine = useCallback(async () => {
    if (!sheetId) return;
    const fresh = await getSheet(sheetId);
    useDocStore.getState().setRevision(fresh.revision);
    await controller.current?.resolveConflictKeepMine();
  }, [sheetId]);

  const saveNow = useCallback(
    async () => (controller.current ? controller.current.settle() : true),
    [],
  );

  const syncRemote = useCallback(
    async (revision: number) => {
      const ctl = controller.current;
      if (!sheetId || !ctl || ctl.currentStatus === "conflict") return;
      if (revision <= useDocStore.getState().revision) return;
      await ctl.exclusive(async () => {
        if (revision <= useDocStore.getState().revision) return;
        try {
          mergeRef.current?.(await getSheet(sheetId));
        } catch {
          // Offline or gone: the next save's 409 brings it in, or the user reloads.
        }
      });
    },
    [sheetId],
  );

  return { status, error, reloadFromServer, keepMine, saveNow, syncRemote };
}
