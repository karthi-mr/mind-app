/**
 * Editable indented outline of the same sheet the map shows: edits go through the shared
 * document store, so both views stay in sync and share undo.
 */
import { ChevronDown, ChevronRight, StickyNote } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
} from "react";
import { MarkerGlyph } from "@/icons/MarkerGlyph";
import { isMac } from "@/hooks/hotkeys";
import { parseTextOutline, insertClip } from "@/store/clipboard";
import { useDocStore } from "@/store/documentStore";
import * as ops from "@/store/topicOps";
import type { Topic } from "@/types/sheet";
import { findMatches } from "./search";
import { indent, outlineRows, shift, type OutlineRow } from "./outlineOps";
import { useViewStore } from "./viewStore";

const doc = () => useDocStore.getState();

function focusRow(id: string, caret: "start" | "end" | "all" = "end") {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLInputElement>(`[data-outline-input="${id}"]`);
    if (!el) return;
    el.focus();
    if (caret === "all") el.select();
    else {
      const at = caret === "start" ? 0 : el.value.length;
      el.setSelectionRange(at, at);
    }
  });
}

type Highlight = "current" | "match" | null;

interface RowProps {
  id: string;
  depth: number;
  topic: Topic;
  /** Topics hidden under this collapsed one (0 when expanded). */
  hiddenCount: number;
  firstFloating: boolean;
  highlight: Highlight;
  selected: boolean;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>, id: string) => void;
  onPaste: (e: React.ClipboardEvent<HTMLInputElement>, id: string) => void;
}

/**
 * One outline row. Memoized: typing in one row of a 2,000-topic outline redraws only that
 * row, because untouched topics keep their object identity across edits.
 */
const OutlineRowView = memo(function OutlineRowView({
  id,
  depth,
  topic: t,
  hiddenCount,
  firstFloating,
  highlight: hl,
  selected,
  onKeyDown,
  onPaste,
}: RowProps) {
  return (
    <div>
      {firstFloating && (
        <div className="mb-1 mt-5 text-xs font-semibold uppercase text-slate-400">
          Floating topic
        </div>
      )}
      <div
        role="treeitem"
        aria-level={depth + 1}
        aria-expanded={t.children.length ? !t.collapsed : undefined}
        aria-selected={selected}
        data-outline-row={id}
        data-highlight={hl ?? undefined}
        className={`group flex items-center gap-1 rounded-md pr-2 ${
          hl === "current"
            ? "bg-yellow-200/70 dark:bg-yellow-500/30"
            : hl
              ? "bg-yellow-100/70 dark:bg-yellow-500/15"
              : selected
                ? "bg-brand-50 dark:bg-brand-900/20"
                : ""
        }`}
        style={{ paddingLeft: depth * 22 }}
      >
        <button
          className={`flex h-6 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 ${
            t.children.length ? "" : "invisible"
          }`}
          onClick={() =>
            doc().commit(t.collapsed ? "Expand" : "Collapse", (d) =>
              ops.setCollapsed(d, id, !t.collapsed),
            )
          }
          aria-label={t.collapsed ? `Expand ${t.title}` : `Collapse ${t.title}`}
          tabIndex={-1}
        >
          {t.collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            depth === 0 ? "bg-brand-500" : "bg-slate-400"
          }`}
        />
        {t.markers.slice(0, 4).map((m) => (
          <MarkerGlyph key={m} id={m} size={14} />
        ))}
        <input
          data-outline-input={id}
          className={`min-w-0 flex-1 rounded bg-transparent px-1.5 py-1 outline-hidden focus:bg-slate-50 focus:ring-1 focus:ring-slate-400 dark:focus:bg-slate-900 ${
            depth === 0 ? "text-lg font-semibold" : depth === 1 ? "font-medium" : "text-sm"
          }`}
          value={t.title}
          placeholder={depth === 0 ? "Central topic" : "Topic"}
          aria-label={`Topic: ${t.title || "empty"}`}
          onFocus={() => {
            const selection = doc().selection;
            if (!selection.includes(id) || selection.length > 1) doc().select([id]);
          }}
          onChange={(e) =>
            doc().commit("Edit text", (d) => ops.setTitle(d, id, e.target.value), undefined, {
              coalesce: `outline-title:${id}`,
            })
          }
          onKeyDown={(e) => onKeyDown(e, id)}
          onPaste={(e) => onPaste(e, id)}
        />
        {t.labels.slice(0, 3).map((l) => (
          <span
            key={l}
            className="shrink-0 rounded-sm bg-slate-100 px-1.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            {l}
          </span>
        ))}
        {t.notes && (
          <StickyNote className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Has notes" />
        )}
        {hiddenCount > 0 && <span className="shrink-0 text-xs text-slate-400">+{hiddenCount}</span>}
      </div>
    </div>
  );
});

export function OutlineView() {
  const sheet = useDocStore((s) => s.sheet);
  const selection = useDocStore((s) => s.selection);
  const find = useViewStore((s) => s.find);
  const rows = useMemo(() => (sheet ? outlineRows(sheet) : []), [sheet]);
  const listRef = useRef<HTMLDivElement>(null);
  // Handlers read the latest rows through a ref, so they stay stable and rows stay memoized.
  const rowsRef = useRef<OutlineRow[]>(rows);
  useLayoutEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const matches = useMemo(
    () => (sheet && find.open && find.query ? findMatches(sheet, find.query, find.matchCase) : []),
    [sheet, find.open, find.query, find.matchCase],
  );
  const matchSet = useMemo(() => new Set(matches), [matches]);
  const current = matches[Math.min(find.index, matches.length - 1)];
  const selectedSet = useMemo(() => new Set(selection), [selection]);

  // Keep the selected (or current find) row in view.
  const focusId = current ?? selection[selection.length - 1];
  useEffect(() => {
    if (!focusId) return;
    listRef.current
      ?.querySelector(`[data-outline-row="${focusId}"]`)
      // scrollIntoView is missing in some test DOMs.
      ?.scrollIntoView?.({ block: "nearest" });
  }, [focusId, rows]);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>, id: string) => {
    const sheetNow = doc().sheet;
    if (!sheetNow) return;
    const rowsNow = rowsRef.current;
    const index = rowsNow.findIndex((r) => r.id === id);
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const topic = sheetNow.topics[id];
    const input = e.currentTarget;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) doc().redo();
      else doc().undo();
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      doc().redo();
      return;
    }
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const newId = ops.newTopicId();
      const atStart = input.selectionStart === 0 && input.value.length > 0;
      doc().commit(
        "Add topic",
        (d) => {
          const t = d.topics[id];
          if (!t) return;
          // Root, floating topics and expanded parents get a first child; others a sibling.
          if (!t.parentId || (t.children.length > 0 && !t.collapsed && !atStart))
            ops.addChild(d, id, newId, "", 0);
          else ops.addSibling(d, id, newId, atStart ? "before" : "after", "");
        },
        [newId],
      );
      focusRow(newId);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) doc().commit("Move up a level", (d) => void ops.promote(d, id), [id]);
      else doc().commit("Indent", (d) => void indent(d, id), [id]);
      focusRow(id);
      return;
    }
    if (e.key === "Backspace" && input.value === "" && topic && topic.parentId) {
      if (topic.children.length > 0) return;
      e.preventDefault();
      const prev = rowsNow[index - 1]?.id;
      doc().commit("Delete topic", (d) => void ops.removeTopics(d, [id]), prev ? [prev] : []);
      if (prev) focusRow(prev);
      return;
    }
    if ((e.altKey || mod) && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      doc().commit("Move topic", (d) => void shift(d, id, e.key === "ArrowUp" ? -1 : 1), [id]);
      focusRow(id);
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const next = rowsNow[index + (e.key === "ArrowUp" ? -1 : 1)];
      if (next) {
        e.preventDefault();
        focusRow(next.id);
      }
      return;
    }
    if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") && topic?.children.length) {
      e.preventDefault();
      doc().commit(e.key === "ArrowLeft" ? "Collapse" : "Expand", (d) =>
        ops.setCollapsed(d, id, e.key === "ArrowLeft"),
      );
    }
  }, []);

  const onPaste = useCallback((e: React.ClipboardEvent<HTMLInputElement>, id: string) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\n")) return;
    const nodes = parseTextOutline(text);
    if (!nodes.length) return;
    e.preventDefault();
    let added: string[] = [];
    doc().commit(
      "Paste",
      (d) => {
        added = nodes.map((n) => insertClip(d, id, n));
      },
      () => added,
    );
  }, []);

  if (!sheet) return null;

  return (
    <div
      ref={listRef}
      className="mf-surface h-full overflow-y-auto bg-white px-6 py-6 dark:bg-slate-950"
      data-main-view
      tabIndex={-1}
    >
      <div className="mx-auto max-w-3xl" role="tree" aria-label="Outline">
        <p className="mb-4 text-xs text-slate-500">
          Enter adds a topic, Tab indents, Shift+Tab outdents, Alt+Shift+↑/↓ moves, Alt+←/→
          collapses. Pasting several lines adds them as subtopics.
        </p>
        {rows.map((row, index) => {
          const t = sheet.topics[row.id];
          if (!t) return null;
          return (
            <OutlineRowView
              key={row.id}
              id={row.id}
              depth={row.depth}
              topic={t}
              hiddenCount={
                t.collapsed && t.children.length > 0 ? ops.subtreeIds(sheet, row.id).length - 1 : 0
              }
              firstFloating={row.tree !== rows[index - 1]?.tree && index > 0}
              highlight={row.id === current ? "current" : matchSet.has(row.id) ? "match" : null}
              selected={selectedSet.has(row.id)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
            />
          );
        })}
      </div>
    </div>
  );
}
