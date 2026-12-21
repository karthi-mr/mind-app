/** Find & replace over topic titles, labels and notes, with next/previous and highlighting. */
import { CaseSensitive, ChevronDown, ChevronUp, Replace, X } from "lucide-react";
import { useQueries } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { getSheet } from "@/api/sheets";
import { useSheetNav } from "@/features/editor/sheetNav";
import { useDocStore } from "@/store/documentStore";
import { toast } from "@/components/toastStore";
import { findMatches, replaceAll, replaceInTopic } from "./search";
import { closeFind, revealTopic } from "./viewCommands";
import { useViewStore } from "./viewStore";

export function FindBar() {
  const find = useViewStore((s) => s.find);
  const setFind = useViewStore((s) => s.setFind);
  const sheet = useDocStore((s) => s.sheet);
  const [showReplace, setShowReplace] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(
    () => (sheet ? findMatches(sheet, find.query, find.matchCase) : []),
    [sheet, find.query, find.matchCase],
  );
  const index = matches.length ? Math.min(find.index, matches.length - 1) : 0;

  useEffect(() => {
    if (find.open) inputRef.current?.focus();
  }, [find.open]);

  if (!find.open) return null;

  const go = (step: number) => {
    if (!matches.length) return;
    const next = (index + step + matches.length) % matches.length;
    setFind({ index: next });
    revealTopic(matches[next] as string);
  };

  const replaceCurrent = () => {
    const id = matches[index];
    if (!id) return;
    let count = 0;
    useDocStore.getState().commit("Replace", (d) => {
      const t = d.topics[id];
      if (t) count = replaceInTopic(t, find.query, find.replacement, find.matchCase);
    });
    if (count === 0) toast("Only titles and labels can be replaced; this match is in the notes");
    // The match list shrinks by one, so the same index is now the next match.
    const after = useDocStore.getState().sheet;
    const rest = after ? findMatches(after, find.query, find.matchCase) : [];
    if (rest.length) {
      const next = Math.min(index, rest.length - 1);
      setFind({ index: next });
      revealTopic(rest[next] as string);
    }
  };

  const replaceEverything = () => {
    let count = 0;
    useDocStore.getState().commit("Replace all", (d) => {
      count = replaceAll(d, find.query, find.replacement, find.matchCase);
    });
    toast(count ? `Replaced ${count} ${count === 1 ? "match" : "matches"}` : "Nothing to replace");
    setFind({ index: 0 });
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeFind();
      document.querySelector<HTMLElement>("[data-main-view]")?.focus();
    }
  };

  const btn =
    "flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800";

  return (
    <div
      className="card absolute right-4 top-3 z-20 w-[22rem] p-2 shadow-lg"
      role="search"
      aria-label="Find and replace"
      onKeyDown={onKey}
    >
      <div className="flex items-center gap-1">
        <button
          className={btn}
          onClick={() => setShowReplace((v) => !v)}
          aria-label={showReplace ? "Hide replace" : "Show replace"}
          aria-expanded={showReplace}
          title="Replace"
        >
          <Replace className="h-4 w-4" />
        </button>
        <input
          id="mf-find-input"
          ref={inputRef}
          className="input h-7 min-w-0 flex-1 px-2 text-sm"
          placeholder="Find in topics, labels, notes"
          aria-label="Find"
          value={find.query}
          onChange={(e) => setFind({ query: e.target.value, index: 0 })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              go(e.shiftKey ? -1 : 1);
            }
          }}
        />
        <span
          className="w-14 text-center text-xs tabular-nums text-slate-500"
          aria-live="polite"
          data-testid="find-count"
        >
          {find.query ? (matches.length ? `${index + 1} of ${matches.length}` : "None") : ""}
        </span>
        <button
          className={`${btn} ${find.matchCase ? "bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white" : ""}`}
          onClick={() => setFind({ matchCase: !find.matchCase, index: 0 })}
          aria-label="Match case"
          aria-pressed={find.matchCase}
          title="Match case"
        >
          <CaseSensitive className="h-4 w-4" />
        </button>
        <button
          className={btn}
          onClick={() => go(-1)}
          disabled={!matches.length}
          aria-label="Previous match"
          title="Previous (Shift+Enter)"
        >
          <ChevronUp className="h-4 w-4" />
        </button>
        <button
          className={btn}
          onClick={() => go(1)}
          disabled={!matches.length}
          aria-label="Next match"
          title="Next (Enter)"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
        <button className={btn} onClick={closeFind} aria-label="Close find" title="Close (Esc)">
          <X className="h-4 w-4" />
        </button>
      </div>
      <OtherSheets query={find.query} matchCase={find.matchCase} />
      {showReplace && (
        <div className="mt-1.5 flex items-center gap-1 pl-8">
          <input
            className="input h-7 min-w-0 flex-1 px-2 text-sm"
            placeholder="Replace with"
            aria-label="Replace with"
            value={find.replacement}
            onChange={(e) => setFind({ replacement: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                replaceCurrent();
              }
            }}
          />
          <button
            className="btn-ghost h-7 px-2 text-xs"
            onClick={replaceCurrent}
            disabled={!matches.length}
          >
            Replace
          </button>
          <button
            className="btn-ghost h-7 px-2 text-xs"
            onClick={replaceEverything}
            disabled={!matches.length}
          >
            All
          </button>
        </div>
      )}
    </div>
  );
}

/** "Also in: Sheet 2 (3)": matches on the map's other sheets, each a button to go there. */
function OtherSheets({ query, matchCase }: { query: string; matchCase: boolean }) {
  const sheets = useSheetNav((s) => s.sheets);
  const currentId = useSheetNav((s) => s.currentId);
  const switchTo = useSheetNav((s) => s.switchTo);
  const others = sheets.filter((s) => s.id !== currentId);
  const active = query.trim().length > 0;
  const results = useQueries({
    queries: others.map((s) => ({
      queryKey: ["find-sheet", s.id],
      queryFn: () => getSheet(s.id),
      enabled: active,
      staleTime: 10_000,
    })),
  });
  const hits = others.flatMap((s, i) => {
    const content = results[i]?.data?.content;
    const found = content && active ? findMatches(content, query, matchCase) : [];
    return found.length ? [{ sheet: s, count: found.length, first: found[0] as string }] : [];
  });
  if (!hits.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-8 text-xs text-slate-500">
      <span>Also in:</span>
      {hits.map((h) => (
        <button
          key={h.sheet.id}
          className="rounded-md px-1.5 py-0.5 text-slate-700 underline-offset-2 hover:bg-slate-100 hover:underline dark:text-slate-200 dark:hover:bg-slate-800"
          onClick={() => void switchTo(h.sheet.id, h.first)}
        >
          {h.sheet.title} ({h.count})
        </button>
      ))}
    </div>
  );
}
