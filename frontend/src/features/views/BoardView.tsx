/**
 * Task board: every topic with task details as a card in To do, Doing or Done. Drag a card
 * (or use its arrow buttons) to move it; each move is a normal, undoable edit of the topic.
 */
import clsx from "clsx";
import { ArrowLeft, ArrowRight, CalendarDays, Plus, User, Hourglass } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { useDocStore } from "@/store/documentStore";
import { BOARD_COLUMNS, type BoardColumn, addBoardTask, boardCards, moveToColumn } from "./board";
import { revealTopic } from "./viewCommands";
import { useViewStore } from "./viewStore";

const doc = () => useDocStore.getState();
const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const TINT: Record<BoardColumn, string> = {
  todo: "bg-slate-400",
  doing: "bg-amber-500",
  done: "bg-emerald-500",
};

function move(id: string, to: BoardColumn) {
  doc().commit("Move task", (d) => moveToColumn(d, id, to), [id]);
}

function openOnMap(id: string) {
  useViewStore.getState().setView("map");
  revealTopic(id);
}

export function BoardView() {
  const sheet = useDocStore((s) => s.sheet);
  const readOnly = useDocStore((s) => s.readOnly);
  const cards = useMemo(() => (sheet ? boardCards(sheet) : []), [sheet]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<BoardColumn | null>(null);
  const [draft, setDraft] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    let id = "";
    doc().commit(
      "Add task",
      (d) => {
        id = addBoardTask(d, title);
      },
      () => (id ? [id] : []),
    );
    setDraft("");
  };

  return (
    <div className="mf-surface flex h-full flex-col bg-slate-50 dark:bg-slate-950">
      <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold">Task board</h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {cards.length} {cards.length === 1 ? "task" : "tasks"} on this sheet · drag cards between
          columns
        </span>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-4 overflow-auto p-4">
        {BOARD_COLUMNS.map((col) => {
          const list = cards.filter((c) => c.column === col.id);
          return (
            <section
              key={col.id}
              aria-label={col.label}
              className={clsx(
                "flex min-h-0 flex-col rounded-2xl bg-slate-100/80 p-2 transition dark:bg-white/[0.04]",
                over === col.id && "ring-2 ring-brand-400",
              )}
              onDragOver={(e) => {
                if (!dragging || readOnly) return;
                e.preventDefault();
                setOver(col.id);
              }}
              onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging) move(dragging, col.id);
                setDragging(null);
                setOver(null);
              }}
            >
              <h3 className="flex items-center gap-2 px-2 py-1.5 text-sm font-bold">
                <span className={clsx("h-2.5 w-2.5 rounded-full", TINT[col.id])} aria-hidden />
                {col.label}
                <span className="ml-auto rounded-full bg-white px-2 text-xs font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {list.length}
                </span>
              </h3>
              {col.id === "todo" && !readOnly && (
                <form onSubmit={add} className="mb-2 flex gap-1.5 px-1">
                  <input
                    className="input py-1.5"
                    placeholder="Add a task…"
                    aria-label="New task"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <button className="btn-primary px-2.5 py-1.5" aria-label="Add task" type="submit">
                    <Plus className="h-4 w-4" />
                  </button>
                </form>
              )}
              <ul className="min-h-16 flex-1 space-y-2 overflow-y-auto px-1 pb-1">
                {list.map((c) => {
                  const index = BOARD_COLUMNS.findIndex((x) => x.id === col.id);
                  const prev = BOARD_COLUMNS[index - 1];
                  const next = BOARD_COLUMNS[index + 1];
                  const overdue = c.column !== "done" && c.due !== null && c.due < today;
                  return (
                    <li
                      key={c.id}
                      draggable={!readOnly}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", c.id);
                        setDragging(c.id);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      className={clsx(
                        "group rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm transition dark:border-white/10 dark:bg-slate-900",
                        !readOnly && "cursor-grab active:cursor-grabbing",
                        dragging === c.id && "opacity-50",
                      )}
                    >
                      {c.parent && (
                        <div className="truncate text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          {c.parent}
                        </div>
                      )}
                      <button
                        type="button"
                        className={clsx(
                          "block w-full text-left text-sm font-semibold hover:underline",
                          c.column === "done" && "text-slate-500 line-through dark:text-slate-400",
                        )}
                        onClick={() => openOnMap(c.id)}
                        title="Show on the map"
                      >
                        {c.title}
                      </button>
                      {c.column === "doing" && (
                        <div
                          className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"
                          role="progressbar"
                          aria-label={`${c.title} progress`}
                          aria-valuenow={c.progress}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className="h-full bg-brand-500"
                            style={{ width: `${c.progress}%` }}
                          />
                        </div>
                      )}
                      {c.waiting.length > 0 && (
                        <p className="mt-2 flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300">
                          <Hourglass className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span className="truncate" title={c.waiting.join(", ")}>
                            Waiting for {c.waiting.join(", ")}
                          </span>
                        </p>
                      )}
                      <div className="mt-2 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                        {c.due && (
                          <span
                            className={clsx(
                              "flex items-center gap-1",
                              overdue && "font-semibold text-red-700 dark:text-red-300",
                            )}
                          >
                            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                            {overdue && <span className="sr-only">Overdue, due </span>}
                            {dateFormat.format(new Date(`${c.due}T00:00:00`))}
                          </span>
                        )}
                        {c.assignee && (
                          <span className="flex min-w-0 items-center gap-1">
                            <User className="h-3.5 w-3.5 shrink-0" aria-hidden />
                            <span className="truncate">{c.assignee}</span>
                          </span>
                        )}
                        {!readOnly && (
                          <span className="ml-auto flex gap-0.5 opacity-60 transition group-hover:opacity-100">
                            {prev && (
                              <button
                                type="button"
                                className="btn-ghost p-1"
                                aria-label={`Move ${c.title} to ${prev.label}`}
                                onClick={() => move(c.id, prev.id)}
                              >
                                <ArrowLeft className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {next && (
                              <button
                                type="button"
                                className="btn-ghost p-1"
                                aria-label={`Move ${c.title} to ${next.label}`}
                                onClick={() => move(c.id, next.id)}
                              >
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
                {list.length === 0 && (
                  <li className="rounded-xl border-2 border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
                    {col.id === "todo"
                      ? "Add a task here, or give any topic task details in the inspector."
                      : "Drop cards here"}
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
