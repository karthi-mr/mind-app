/**
 * Bringing queued offline saves back:
 * - flushQueuedSaves: sends saves for sheets that aren't open (app start, back online).
 * - restoreQueued: re-applies a queued save to the sheet just opened in the editor.
 */
import { ApiError } from "@/api/client";
import { saveSheet } from "@/api/sheets";
import { allQueued, clearQueued, getQueued } from "@/lib/offlineQueue";
import { useDocStore } from "@/store/documentStore";
import type { SheetContent } from "@/types/sheet";

let flushing: Promise<number> | null = null;

/**
 * Try every queued save except the open sheet's (the editor handles that one). A save the
 * server rejects as out of date (409) stays queued until its sheet is opened, where the
 * conflict dialog lets the user choose. Resolves to how many were saved.
 */
export function flushQueuedSaves(openSheetId: string | null = null): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let saved = 0;
    for (const q of await allQueued()) {
      if (q.sheetId === openSheetId) continue;
      try {
        await saveSheet(q.sheetId, q.content, q.revision);
        await clearQueued(q.sheetId);
        saved += 1;
      } catch (err) {
        // Gone for good (deleted sheet, invalid content): nothing to retry.
        if (err instanceof ApiError && (err.status === 404 || err.status === 422)) {
          await clearQueued(q.sheetId);
        }
      }
    }
    return saved;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

function replaceContent(draft: SheetContent, next: SheetContent): void {
  const target = draft as unknown as Record<string, unknown>;
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, structuredClone(next));
}

/**
 * If the sheet now open has a queued offline save, apply it as one undoable step so
 * autosave sends it. When the server moved on since (another device saved), the queued
 * revision is kept, so the save gets a 409 and the conflict dialog asks what to keep.
 * Resolves true when something was restored.
 */
export async function restoreQueued(sheetId: string): Promise<boolean> {
  const queued = await getQueued(sheetId);
  const doc = useDocStore.getState();
  if (!queued || doc.sheetId !== sheetId || !doc.sheet) return false;
  const serverRevision = doc.revision;
  if (queued.revision !== serverRevision) doc.setRevision(queued.revision);
  const changed = doc.commit("Restore offline changes", (d) => replaceContent(d, queued.content), [
    queued.content.rootTopicId,
  ]);
  if (!changed) {
    // Already on the server (saved from another tab): nothing to restore.
    doc.setRevision(serverRevision);
    await clearQueued(sheetId);
  }
  return changed;
}
