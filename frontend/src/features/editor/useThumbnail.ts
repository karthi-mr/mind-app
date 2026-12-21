/**
 * Keep the dashboard thumbnail current: after saves to the map's first sheet (at most every
 * 20 seconds), soon after opening a map that has none, and when leaving the editor.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { mapsKey } from "@/api/maps";
import { uploadThumbnail } from "@/io/thumbnail";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";

const AFTER_SAVE_MS = 20_000;
const FIRST_MS = 3_000;

export function useThumbnail(
  mapId: string,
  sheetId: string | null,
  isFirstSheet: boolean,
  hasThumbnail: boolean,
): void {
  const qc = useQueryClient();
  useEffect(() => {
    // Tests have no canvas to draw on.
    if (!sheetId || !isFirstSheet || import.meta.env.MODE === "test") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let dirty = !hasThumbnail;
    let lastRevision = useDocStore.getState().revision;

    const run = () => {
      timer = null;
      const doc = useDocStore.getState();
      if (!dirty || !doc.sheet || doc.sheetId !== sheetId) return;
      dirty = false;
      uploadThumbnail(mapId, doc.sheet, useUiStore.getState().colorMode)
        .then(() => qc.invalidateQueries({ queryKey: mapsKey }))
        .catch(() => {
          /* a missing thumbnail only means the dashboard shows an icon */
        });
    };

    const unsubscribe = useDocStore.subscribe((s) => {
      if (s.sheetId === sheetId && s.revision !== lastRevision) {
        lastRevision = s.revision;
        dirty = true;
        timer ??= setTimeout(run, AFTER_SAVE_MS);
      }
    });
    if (dirty) timer = setTimeout(run, FIRST_MS);
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
      run();
    };
    // hasThumbnail only matters when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapId, sheetId, isFirstSheet, qc]);
}
