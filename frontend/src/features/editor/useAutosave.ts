import { useCallback, useEffect, useRef, useState } from "react";
import { getSheet, saveSheet } from "@/api/sheets";
import { useDocStore } from "@/store/documentStore";
import { clearQueued, queueSave } from "@/lib/offlineQueue";
import { flushQueuedSaves } from "./offlineSync";
import { SaveController, type SaveStatus } from "./saveController";

/** How often, at most, the open sheet is written to the offline queue while offline. */
const QUEUE_THROTTLE_MS = 500;

export interface AutosaveState {
  status: SaveStatus;
  error: string | null;
  reloadFromServer: () => Promise<void>;
  keepMine: () => Promise<void>;
  /** Save pending edits and wait; true when everything is saved. */
  saveNow: () => Promise<boolean>;
}

/** Wires the document store to a SaveController for the open sheet. */
export function useAutosave(sheetId: string | null): AutosaveState {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<SaveController | null>(null);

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
    const ctl = new SaveController(
      {
        snapshot: () => {
          const s = useDocStore.getState();
          return s.sheet && s.sheetId === sheetId
            ? { content: s.sheet, revision: s.revision, changeId: s.changeId }
            : null;
        },
        save: (content, revision) => saveSheet(sheetId, content, revision),
        onSaved: (revision) => {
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

  return { status, error, reloadFromServer, keepMine, saveNow };
}
