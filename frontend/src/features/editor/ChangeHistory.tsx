/** Change history: who changed what on this map and when, with Undo for one change. */
import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Undo2, X } from "lucide-react";
import { useState } from "react";
import { changesKey, type MapChange, undoChange, useChanges } from "@/api/changes";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";

interface Props {
  mapId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Saves pending edits first, so an undo applies to the latest state. */
  saveNow: () => Promise<boolean>;
  /** The server changed this sheet: merge it into the editor. */
  onUndone: (sheetId: string, revision: number) => void;
}

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function byDay(changes: MapChange[]): [string, MapChange[]][] {
  const groups = new Map<string, MapChange[]>();
  for (const c of changes) {
    const day = dayFormat.format(new Date(c.updated_at));
    groups.set(day, [...(groups.get(day) ?? []), c]);
  }
  return [...groups.entries()];
}

export function ChangeHistory({ mapId, open, onOpenChange, saveNow, onUndone }: Props) {
  const qc = useQueryClient();
  const changes = useChanges(mapId, open);
  const [undoing, setUndoing] = useState<MapChange | null>(null);
  const all = changes.data?.pages.flat() ?? [];
  const manySheets = new Set(all.map((c) => c.sheet_id)).size > 1;

  const undo = async () => {
    if (!undoing) return;
    try {
      if (!(await saveNow())) throw new Error("Your latest edits aren't saved yet; try again.");
      const result = await undoChange(mapId, undoing.id);
      onUndone(undoing.sheet_id, result.revision);
      await qc.invalidateQueries({ queryKey: changesKey(mapId) });
      toast(
        result.skipped
          ? `Change undone. ${result.skipped} part${result.skipped === 1 ? " was" : "s were"} left alone because ${result.skipped === 1 ? "it's" : "they've"} been changed again since.`
          : `Undid ${undoing.user_name}'s change`,
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't undo the change", "error");
    }
  };

  return (
    <>
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
          <Dialog.Content className="card fixed right-4 top-4 z-50 flex max-h-[calc(100vh-2rem)] w-[min(94vw,28rem)] flex-col p-0">
            <div className="flex items-start gap-3 border-b border-slate-200 p-5 dark:border-slate-800">
              <div className="min-w-0 flex-1">
                <Dialog.Title className="text-lg font-semibold">Change history</Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Who changed what on this map. One person&apos;s edits within five minutes show as
                  one change.
                </Dialog.Description>
              </div>
              <Dialog.Close className="btn-ghost px-1.5 py-1" aria-label="Close">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {changes.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
              {changes.isError && (
                <p role="alert" className="text-sm text-red-600">
                  Couldn&apos;t load the history: {changes.error.message}
                </p>
              )}
              {changes.data && all.length === 0 && (
                <p className="text-sm text-slate-500">
                  No changes recorded yet. Edits made from now on show up here.
                </p>
              )}
              {byDay(all).map(([day, items]) => (
                <section key={day} className="mb-5" aria-label={day}>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {day}
                  </h3>
                  <ol className="space-y-3">
                    {items.map((c) => (
                      <li key={c.id} className="flex gap-3" data-change-id={c.id}>
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white"
                          aria-hidden
                        >
                          {initials(c.user_name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                            <span className="font-semibold">{c.user_name}</span>
                            <span className="text-xs text-slate-500">
                              {timeFormat.format(new Date(c.updated_at))}
                              {manySheets && ` · ${c.sheet_title}`}
                            </span>
                          </div>
                          {c.is_undo && (
                            <p className="text-xs font-medium text-slate-500">
                              Undid an earlier change
                            </p>
                          )}
                          <ul className="mt-0.5 space-y-0.5 text-sm text-slate-700 dark:text-slate-300">
                            {c.items.map((line, i) => (
                              <li key={i} className={c.undone_at ? "line-through opacity-60" : ""}>
                                {line}
                              </li>
                            ))}
                          </ul>
                          {c.undone_at && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              Undone by {c.undone_by ?? "someone"}
                            </p>
                          )}
                        </div>
                        {c.can_undo && (
                          <button
                            className="btn-ghost h-8 shrink-0 px-2 py-1 text-xs"
                            onClick={() => setUndoing(c)}
                            aria-label={`Undo ${c.user_name}'s change at ${timeFormat.format(new Date(c.updated_at))}`}
                          >
                            <Undo2 className="h-3.5 w-3.5" /> Undo
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
              {changes.hasNextPage && (
                <button
                  className="btn-ghost w-full justify-center"
                  disabled={changes.isFetchingNextPage}
                  onClick={() => void changes.fetchNextPage()}
                >
                  {changes.isFetchingNextPage ? "Loading…" : "Show older changes"}
                </button>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ConfirmDialog
        open={undoing !== null}
        onOpenChange={(o) => !o && setUndoing(null)}
        title={`Undo ${undoing?.user_name ?? ""}'s change?`}
        description="What this change did is put back, everywhere it hasn't been changed again since. Topics it added are removed (anything added under them later moves up a level). You can undo the undo from this list."
        confirmLabel="Undo change"
        onConfirm={undo}
      />
    </>
  );
}
