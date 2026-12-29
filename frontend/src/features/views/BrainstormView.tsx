/**
 * Brainstorm board: type ideas as fast as they come, sort them into groups by dragging
 * (or Alt+←/→ on a focused card), then turn groups into branches of the map.
 */
import { GitBranchPlus, Plus, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import { toast } from "@/components/toastStore";
import { useDocStore } from "@/store/documentStore";
import type { BrainstormGroup, BrainstormIdea } from "@/types/sheet";
import * as bs from "./brainstormOps";
import { useViewStore } from "./viewStore";

const doc = () => useDocStore.getState();
const DRAG_THRESHOLD = 4;

/** Where a pointer is over the board: a column (null = Ideas) and the card it is over. */
function dropTarget(x: number, y: number): { column: string | null; before: string | null } | null {
  const el = document.elementFromPoint(x, y);
  const col = el?.closest<HTMLElement>("[data-column]");
  if (!col) return null;
  const id = col.dataset.column as string;
  const card = el?.closest<HTMLElement>("[data-idea]");
  return { column: id === "inbox" ? null : id, before: card?.dataset.idea ?? null };
}

/** A column: null is the ungrouped "Ideas" inbox. */
type Column = { group: BrainstormGroup | null; ideas: BrainstormIdea[] };

function toBranches(groupIds: string[], ungrouped: boolean) {
  let created: string[] = [];
  doc().commit(
    "Add brainstorm to map",
    (d) => {
      created = bs.groupsToBranches(d, groupIds);
      if (ungrouped) created = [...created, ...bs.ungroupedToTopics(d)];
    },
    () => created,
  );
  if (created.length) {
    toast(`Added ${created.length} ${created.length === 1 ? "branch" : "branches"} to the map`);
    useViewStore.getState().setView("map");
  }
}

export function BrainstormView() {
  const sheet = useDocStore((s) => s.sheet);
  const [draft, setDraft] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [over, setOver] = useState<string | null | undefined>(undefined);
  const press = useRef<{ id: string; x: number; y: number; started: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ text: string; x: number; y: number } | null>(null);
  /** The idea whose text is being edited; other cards are plain, draggable text. */
  const [editing, setEditing] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const brainstorm = sheet?.brainstorm;

  const columns = useMemo<Column[]>(() => {
    const ideas = brainstorm?.ideas ?? [];
    const groups = brainstorm?.groups ?? [];
    return [
      { group: null, ideas: ideas.filter((i) => i.groupId === null) },
      ...groups.map((g) => ({ group: g, ideas: ideas.filter((i) => i.groupId === g.id) })),
    ];
  }, [brainstorm]);

  if (!sheet) return null;
  const groupIds = columns.flatMap((c) => (c.group ? [c.group.id] : []));
  const targetValid = target && groupIds.includes(target) ? target : null;

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    doc().commit("Add idea", (d) => void bs.addIdea(d, text, targetValid));
    setDraft("");
    inputRef.current?.focus();
  };

  // Pointer-based dragging works with mouse, touch and pen alike.
  const onCardPointerDown = (e: PointerEvent<HTMLLIElement>, id: string) => {
    if (editing === id || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    press.current = { id, x: e.clientX, y: e.clientY, started: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onCardPointerMove = (e: PointerEvent<HTMLLIElement>, text: string) => {
    const p = press.current;
    if (!p) return;
    if (!p.started && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
    p.started = true;
    setGhost({ text, x: e.clientX, y: e.clientY });
    const t = dropTarget(e.clientX, e.clientY);
    setOver(t ? t.column : undefined);
  };
  const onCardPointerUp = (e: PointerEvent<HTMLLIElement>) => {
    const p = press.current;
    press.current = null;
    setGhost(null);
    setOver(undefined);
    if (!p?.started) return;
    const t = dropTarget(e.clientX, e.clientY);
    if (!t) return;
    const before = t.before === p.id ? null : t.before;
    doc().commit("Move idea", (d) => bs.moveIdea(d, p.id, t.column, before));
  };

  const shiftIdea = (idea: BrainstormIdea, step: -1 | 1) => {
    const order: (string | null)[] = [null, ...groupIds];
    const next = order[order.indexOf(idea.groupId) + step];
    if (next === undefined) return;
    doc().commit("Move idea", (d) => bs.moveIdea(d, idea.id, next));
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-idea="${idea.id}"]`)?.focus(),
    );
  };

  const hasGroupedIdeas = columns.some((c) => c.group && c.ideas.length > 0);

  return (
    <div
      className="mf-surface flex h-full flex-col bg-slate-50 dark:bg-slate-950"
      data-main-view
      tabIndex={-1}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <input
          ref={inputRef}
          autoFocus
          className="input h-9 min-w-64 flex-1"
          placeholder="Type an idea and press Enter"
          aria-label="New idea"
          value={draft}
          maxLength={2000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <select
          className="input h-9 w-44 text-sm"
          aria-label="Add ideas to"
          value={targetValid ?? ""}
          onChange={(e) => setTarget(e.target.value || null)}
        >
          <option value="">Add to: Ideas</option>
          {columns.flatMap((c) =>
            c.group
              ? [
                  <option key={c.group.id} value={c.group.id}>
                    Add to: {c.group.title || "Untitled group"}
                  </option>,
                ]
              : [],
          )}
        </select>
        <button className="btn-primary h-9" onClick={submit} disabled={!draft.trim()}>
          Add
        </button>
        <div className="mx-1 h-6 w-px bg-slate-200 dark:bg-slate-700" />
        <button
          className="btn-ghost h-9 gap-1.5"
          onClick={() => doc().commit("Add group", (d) => void bs.addGroup(d))}
        >
          <Plus className="h-4 w-4" /> Group
        </button>
        <button
          className="btn-ghost h-9 gap-1.5"
          onClick={() => toBranches(groupIds, false)}
          disabled={!hasGroupedIdeas && groupIds.length === 0}
          title="Each group becomes a main topic with its ideas as subtopics"
        >
          <GitBranchPlus className="h-4 w-4" /> All groups to map
        </button>
      </div>
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4">
        {columns.map((col) => {
          const key = col.group?.id ?? null;
          return (
            <section
              key={key ?? "inbox"}
              className={`flex w-64 shrink-0 flex-col rounded-xl border bg-white transition-colors dark:bg-slate-900 ${
                over === key
                  ? "border-brand-400 ring-2 ring-brand-200 dark:ring-brand-900"
                  : "border-slate-200 dark:border-slate-800"
              }`}
              aria-label={col.group ? `Group ${col.group.title}` : "Ideas"}
              data-column={key ?? "inbox"}
            >
              <header className="flex items-center gap-1 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                {col.group ? (
                  <input
                    className="min-w-0 flex-1 rounded-sm bg-transparent px-1 py-0.5 text-sm font-semibold outline-hidden focus:bg-slate-50 focus:ring-1 focus:ring-slate-400 dark:focus:bg-slate-800"
                    value={col.group.title}
                    aria-label="Group name"
                    onChange={(e) =>
                      doc().commit(
                        "Rename group",
                        (d) => bs.renameGroup(d, key as string, e.target.value),
                        undefined,
                        { coalesce: `group-title:${key}` },
                      )
                    }
                  />
                ) : (
                  <h3 className="flex-1 px-1 text-sm font-semibold">Ideas</h3>
                )}
                <span className="text-xs tabular-nums text-slate-400">{col.ideas.length}</span>
                {col.group ? (
                  <>
                    <button
                      className="rounded-sm p-1 text-slate-400 hover:text-brand-600 disabled:opacity-30"
                      onClick={() => toBranches([key as string], false)}
                      aria-label={`Add “${col.group.title}” to the map`}
                      title="Add this group to the map as a branch"
                    >
                      <GitBranchPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      className="rounded-sm p-1 text-slate-400 hover:text-red-600"
                      onClick={() =>
                        doc().commit("Delete group", (d) => bs.removeGroup(d, key as string))
                      }
                      aria-label={`Delete group “${col.group.title}”`}
                      title="Delete group (its ideas go back to Ideas)"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  col.ideas.length > 0 && (
                    <button
                      className="rounded-sm p-1 text-slate-400 hover:text-brand-600"
                      onClick={() => toBranches([], true)}
                      aria-label="Add ungrouped ideas to the map as main topics"
                      title="Add these ideas to the map as main topics"
                    >
                      <GitBranchPlus className="h-3.5 w-3.5" />
                    </button>
                  )
                )}
              </header>
              <ul className="flex min-h-24 flex-1 flex-col gap-1.5 overflow-y-auto p-2">
                {col.ideas.length === 0 && (
                  <li className="px-2 py-6 text-center text-xs text-slate-400">
                    {col.group ? "Drag ideas here" : "New ideas land here"}
                  </li>
                )}
                {col.ideas.map((idea) => (
                  <li
                    key={idea.id}
                    data-idea={idea.id}
                    tabIndex={0}
                    onDoubleClick={() => setEditing(idea.id)}
                    onPointerDown={(e) => onCardPointerDown(e, idea.id)}
                    onPointerMove={(e) => onCardPointerMove(e, idea.text)}
                    onPointerUp={onCardPointerUp}
                    onPointerCancel={() => {
                      press.current = null;
                      setGhost(null);
                      setOver(undefined);
                    }}
                    onKeyDown={(e) => {
                      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
                        e.preventDefault();
                        shiftIdea(idea, e.key === "ArrowLeft" ? -1 : 1);
                      } else if (e.key === "Enter" && (e.target as HTMLElement).tagName === "LI") {
                        e.preventDefault();
                        setEditing(idea.id);
                      } else if (e.key === "Delete" || e.key === "Backspace") {
                        if ((e.target as HTMLElement).tagName === "LI") {
                          e.preventDefault();
                          doc().commit("Delete idea", (d) => bs.removeIdea(d, idea.id));
                        }
                      }
                    }}
                    className="group flex cursor-grab touch-none select-none items-start gap-1 rounded-lg border border-slate-200 bg-amber-50 px-2 py-1.5 text-sm shadow-xs outline-hidden focus:ring-2 focus:ring-slate-400 active:cursor-grabbing dark:border-slate-700 dark:bg-amber-500/10"
                    aria-label={`Idea: ${idea.text}. Enter edits, Alt+arrow keys move it between groups.`}
                  >
                    <span
                      className={`min-w-0 flex-1 whitespace-pre-wrap wrap-break-word outline-hidden ${
                        editing === idea.id ? "cursor-text select-text" : ""
                      }`}
                      contentEditable={editing === idea.id}
                      suppressContentEditableWarning
                      role={editing === idea.id ? "textbox" : undefined}
                      aria-label={editing === idea.id ? "Idea text" : undefined}
                      ref={(el) => {
                        if (el && editing === idea.id && document.activeElement !== el) {
                          el.focus();
                          const range = document.createRange();
                          range.selectNodeContents(el);
                          window.getSelection()?.removeAllRanges();
                          window.getSelection()?.addRange(range);
                        }
                      }}
                      onBlur={(e) => {
                        setEditing(null);
                        const text = e.currentTarget.textContent?.trim() ?? "";
                        if (text === idea.text) return;
                        if (!text) doc().commit("Delete idea", (d) => bs.removeIdea(d, idea.id));
                        else doc().commit("Edit idea", (d) => bs.editIdea(d, idea.id, text));
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter" || e.key === "Escape") {
                          e.preventDefault();
                          if (e.key === "Escape") e.currentTarget.textContent = idea.text;
                          e.currentTarget.blur();
                        }
                      }}
                    >
                      {idea.text}
                    </span>
                    <button
                      className="rounded-sm p-0.5 text-slate-400 opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
                      onClick={() => doc().commit("Delete idea", (d) => bs.removeIdea(d, idea.id))}
                      aria-label={`Delete idea “${idea.text}”`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <button
          className="flex w-48 shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 text-sm text-slate-500 hover:border-brand-300 hover:text-brand-600 dark:border-slate-800"
          onClick={() => doc().commit("Add group", (d) => void bs.addGroup(d))}
        >
          <Plus className="h-4 w-4" /> New group
        </button>
      </div>
      {ghost && (
        <div
          className="pointer-events-none fixed z-50 max-w-56 -translate-x-1/2 -translate-y-1/2 rotate-2 rounded-lg border border-brand-300 bg-amber-50 px-2 py-1.5 text-sm shadow-lg dark:bg-amber-900/60"
          style={{ left: ghost.x, top: ghost.y }}
          aria-hidden="true"
        >
          {ghost.text}
        </div>
      )}
    </div>
  );
}
