/** Map statistics: counts for this sheet or the whole map, its labels and a word cloud. */
import * as Dialog from "@radix-ui/react-dialog";
import { useQueries } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { getSheet } from "@/api/sheets";
import { useSheetNav } from "@/features/editor/sheetNav";
import { useViewStore } from "@/features/views/viewStore";
import { openFind } from "@/features/views/viewCommands";
import { useDocStore } from "@/store/documentStore";
import type { SheetContent } from "@/types/sheet";
import { computeStats } from "./stats";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Scope = "sheet" | "map";

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
      <div className="text-xl font-bold tabular-nums">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}

export function StatsDialog({ open, onOpenChange }: Props) {
  const [scope, setScope] = useState<Scope>("sheet");
  const current = useDocStore((s) => s.sheet);
  const currentId = useDocStore((s) => s.sheetId);
  const sheets = useSheetNav((s) => s.sheets);
  const others = sheets.filter((s) => s.id !== currentId);
  const fetched = useQueries({
    queries: others.map((s) => ({
      queryKey: ["stats-sheet", s.id],
      queryFn: () => getSheet(s.id),
      enabled: open && scope === "map",
      staleTime: 30_000,
    })),
  });
  const loading = scope === "map" && fetched.some((q) => q.isLoading);
  const fetchedKey = fetched.map((q) => q.dataUpdatedAt).join();
  const contents: SheetContent[] = useMemo(() => {
    const list = current ? [current] : [];
    if (scope === "map") for (const q of fetched) if (q.data) list.push(q.data.content);
    return list;
    // `fetched` is a new array every render; its data is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, scope, fetchedKey]);
  const stats = useMemo(() => computeStats(contents), [contents]);
  const max = stats.words_top[0]?.[1] ?? 1;

  const findWord = (word: string) => {
    onOpenChange(false);
    useViewStore.getState().setFind({ query: word });
    openFind();
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className="card fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(94vw,40rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6">
          <div className="mb-4 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-lg font-semibold">Statistics</Dialog.Title>
              <Dialog.Description className="text-sm text-slate-500">
                Click a word to find it in the map.
              </Dialog.Description>
            </div>
            {sheets.length > 1 && (
              <div
                role="radiogroup"
                aria-label="Count"
                className="inline-flex rounded-full bg-slate-100 p-0.5 text-sm dark:bg-white/10"
              >
                {(["sheet", "map"] as const).map((s) => (
                  <button
                    key={s}
                    role="radio"
                    aria-checked={scope === s}
                    onClick={() => setScope(s)}
                    className={`rounded-full px-3 py-1 ${scope === s ? "bg-white font-semibold shadow-card dark:bg-slate-800" : ""}`}
                  >
                    {s === "sheet" ? "This sheet" : "Whole map"}
                  </button>
                ))}
              </div>
            )}
            <Dialog.Close className="btn-ghost px-1.5 py-1" aria-label="Close">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          {loading ? (
            <p className="text-sm text-slate-500">Counting every sheet…</p>
          ) : (
            <>
              <section aria-label="Counts" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                <Tile label="topics" value={stats.topics} />
                <Tile label="words" value={stats.words} />
                <Tile label="levels deep" value={stats.depth} />
                <Tile label="notes" value={stats.notes} />
                <Tile
                  label="tasks done"
                  value={stats.tasks ? `${stats.tasksDone} / ${stats.tasks}` : "0"}
                />
                <Tile label="comments" value={stats.comments} />
                <Tile label="images" value={stats.images} />
                <Tile label="links" value={stats.links} />
              </section>
              <h3 className="mb-2 mt-5 text-sm font-semibold">Most-used words</h3>
              {stats.words_top.length ? (
                <ul
                  aria-label="Word cloud"
                  className="flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1 rounded-xl bg-slate-50 p-4 dark:bg-white/5"
                >
                  {stats.words_top.map(([word, n], i) => {
                    const weight = Math.sqrt(n / max);
                    return (
                      <li key={word}>
                        <button
                          onClick={() => findWord(word)}
                          title={`${word}: ${n}× — find it`}
                          aria-label={`${word}, used ${n} time${n === 1 ? "" : "s"}`}
                          className={`rounded leading-none hover:underline ${
                            i % 2
                              ? "text-brand-800 dark:text-brand-200"
                              : "text-brand-700 dark:text-brand-300"
                          }`}
                          style={{
                            fontSize: `${Math.round(12 + 26 * weight)}px`,
                            fontWeight: weight > 0.6 ? 800 : weight > 0.3 ? 600 : 500,
                          }}
                        >
                          {word}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No words yet.</p>
              )}
              {stats.labels.length > 0 && (
                <>
                  <h3 className="mb-2 mt-5 text-sm font-semibold">Labels</h3>
                  <ul className="flex flex-wrap gap-1.5" aria-label="Labels">
                    {stats.labels.map(([label, n]) => (
                      <li
                        key={label}
                        className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs dark:bg-white/10"
                      >
                        {label} <span className="text-slate-500">{n}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
