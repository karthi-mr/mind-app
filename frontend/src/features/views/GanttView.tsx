/**
 * Gantt chart of topics with task dates. Dragging a bar moves the task; dragging an end
 * changes its start or due date. Every change is a normal (undoable) edit of the topic.
 */
import { CalendarPlus, Check } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import { useDocStore } from "@/store/documentStore";
import { allFollowers, pushFollowers, waitsFor } from "@/store/taskLinks";
import { useUiStore } from "@/store/uiStore";
import type { SheetContent, TaskInfo } from "@/types/sheet";
import { topicsInOrder } from "./search";
import {
  draggedRange,
  fromDay,
  ganttTasks,
  ganttWindow,
  taskRange,
  today,
  type GanttDrag,
  type GanttTask,
} from "./gantt";
import { revealTopic } from "./viewCommands";
import { useViewStore } from "./viewStore";

const ROW = 36;
const HEAD = 44;
const LEFT = 260;
const SCALES = { days: 34, weeks: 12 } as const;
type Scale = keyof typeof SCALES;

const doc = () => useDocStore.getState();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Dates = Map<string, Pick<TaskInfo, "start" | "due">>;

/** The dates of every task waiting for `id`, to go back to while a bar is dragged about. */
function followerDates(sheet: SheetContent, id: string): Dates {
  return new Map(
    [...allFollowers(sheet, id)].map((f) => {
      const task = sheet.topics[f]?.task;
      return [f, { start: task?.start, due: task?.due }];
    }),
  );
}

function setDates(
  id: string,
  start: number,
  end: number,
  { coalesce, push, before }: { coalesce?: string; push: boolean; before?: Dates },
) {
  doc().commit(
    "Change task dates",
    (d) => {
      const t = d.topics[id];
      if (!t) return;
      before?.forEach((dates, f) => {
        const task = d.topics[f]?.task;
        if (task) Object.assign(task, dates);
      });
      t.task = { ...(t.task ?? { done: false }), start: fromDay(start), due: fromDay(end) };
      if (push) pushFollowers(d, id);
    },
    undefined,
    coalesce ? { coalesce } : undefined,
  );
}

/** An arrow from the end of each task to the start of the ones waiting for it. */
function LinkArrows({
  links,
  tasks,
  x,
  dayW,
  width,
}: {
  links: { from: number; to: number }[];
  tasks: GanttTask[];
  x: (day: number) => number;
  dayW: number;
  width: number;
}) {
  if (!links.length) return null;
  return (
    <svg
      className="pointer-events-none absolute z-[1]"
      style={{ left: LEFT, top: HEAD }}
      width={width}
      height={tasks.length * ROW}
      aria-hidden
    >
      {links.map(({ from, to }) => {
        const a = tasks[from] as GanttTask;
        const b = tasks[to] as GanttTask;
        const x1 = x(a.end) + dayW - 2;
        const x2 = x(b.start) + 2;
        const y1 = from * ROW + ROW / 2;
        const y2 = to * ROW + ROW / 2;
        // Straight across when there's room, otherwise round the back through the row gap.
        const late = b.start <= a.end;
        const mid = y2 > y1 ? y2 - ROW / 2 : y2 + ROW / 2;
        const path =
          x2 - x1 >= 12
            ? `M${x1},${y1} H${x1 + 6} V${y2} H${x2 - 5}`
            : `M${x1},${y1} h6 V${mid} H${x2 - 10} V${y2} H${x2 - 5}`;
        return (
          <g
            key={`${a.id}-${b.id}`}
            data-gantt-link={`${a.id}>${b.id}`}
            className={late ? "text-red-500" : "text-slate-400 dark:text-slate-500"}
          >
            <path d={path} fill="none" stroke="currentColor" strokeWidth={1.5} />
            <path d={`M${x2},${y2} l-6,-4 v8 Z`} fill="currentColor" />
          </g>
        );
      })}
    </svg>
  );
}

export function GanttView() {
  const sheet = useDocStore((s) => s.sheet);
  const selection = useDocStore((s) => s.selection);
  const [scale, setScale] = useState<Scale>("days");
  const drag = useRef<{
    id: string;
    kind: GanttDrag;
    x: number;
    range: { start: number; end: number };
    key: string;
    before: Dates;
  } | null>(null);
  // Moving a task also moves the ones waiting for it when they'd start too early.
  const [push, setPush] = useState(true);
  const now = today();

  const tasks = useMemo(() => (sheet ? ganttTasks(sheet) : []), [sheet]);
  // The window only grows while dragging, so bars don't jump under the pointer.
  const win = useMemo(() => ganttWindow(tasks, now), [tasks, now]);
  const unscheduled = useMemo(
    () =>
      sheet
        ? topicsInOrder(sheet)
            .filter((id) => !taskRange(sheet.topics[id]?.task))
            .slice(0, 300)
        : [],
    [sheet],
  );
  const links = useMemo(() => {
    if (!sheet) return [];
    const row = new Map(tasks.map((t, i) => [t.id, i]));
    return tasks.flatMap((t, to) =>
      waitsFor(sheet, t.id)
        .filter((b) => row.has(b))
        .map((b) => ({ from: row.get(b) as number, to })),
    );
  }, [sheet, tasks]);
  if (!sheet) return null;

  const dayW = SCALES[scale];
  const days = win.to - win.from + 1;
  const width = days * dayW;
  const x = (day: number) => (day - win.from) * dayW;

  const onPointerDown = (e: PointerEvent, id: string, kind: GanttDrag) => {
    const t = tasks.find((task) => task.id === id);
    if (!t) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id,
      kind,
      x: e.clientX,
      range: t,
      key: `gantt:${id}:${Date.now()}`,
      before: followerDates(sheet, id),
    };
    doc().select([id]);
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const delta = Math.round((e.clientX - d.x) / dayW);
    const next = draggedRange(d.range, d.kind, delta);
    const cur = tasks.find((t) => t.id === d.id);
    if (cur && (cur.start !== next.start || cur.end !== next.end))
      setDates(d.id, next.start, next.end, { coalesce: d.key, push, before: d.before });
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const schedule = (id: string) => {
    setDates(id, now, now + 2, { push });
    doc().select([id]);
  };

  const header: { day: number; label: string; major: boolean }[] = [];
  for (let day = win.from; day <= win.to; day++) {
    const date = new Date(day * 86_400_000);
    const dom = date.getUTCDate();
    const dow = date.getUTCDay();
    if (scale === "days") header.push({ day, label: String(dom), major: dom === 1 });
    else if (dow === 1)
      header.push({ day, label: `${dom} ${MONTHS[date.getUTCMonth()]}`, major: true });
  }
  const months: { day: number; label: string }[] = [];
  for (let day = win.from; day <= win.to; day++) {
    const date = new Date(day * 86_400_000);
    if (day === win.from || date.getUTCDate() === 1)
      months.push({ day, label: `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}` });
  }

  return (
    <div
      className="mf-surface flex h-full flex-col bg-white dark:bg-slate-950"
      data-main-view
      tabIndex={-1}
    >
      <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-2 dark:border-slate-800">
        <h2 className="text-sm font-semibold">Gantt</h2>
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
        </span>
        <div className="flex-1" />
        {links.length > 0 && (
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} />
            Move waiting tasks too
          </label>
        )}
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <CalendarPlus className="h-3.5 w-3.5" />
          <select
            className="input h-7 max-w-56 py-0 text-xs"
            aria-label="Schedule a topic"
            value=""
            onChange={(e) => e.target.value && schedule(e.target.value)}
          >
            <option value="">Schedule a topic…</option>
            {unscheduled.map((id) => (
              <option key={id} value={id}>
                {sheet.topics[id]?.title || "Untitled"}
              </option>
            ))}
          </select>
        </label>
        <div
          className="flex rounded-md bg-slate-100 p-0.5 dark:bg-slate-800"
          role="group"
          aria-label="Scale"
        >
          {(["days", "weeks"] as const).map((s) => (
            <button
              key={s}
              className={`rounded px-2 py-0.5 text-xs capitalize ${
                scale === s
                  ? "bg-white shadow-sm dark:bg-slate-950"
                  : "text-slate-600 dark:text-slate-300"
              }`}
              aria-pressed={scale === s}
              onClick={() => setScale(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      {tasks.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-slate-600 dark:text-slate-300">
          <p>No topics have task dates yet.</p>
          <p>
            Give a topic a start or due date in the inspector&apos;s Topic tab (Task), or pick one
            from “Schedule a topic” above.
          </p>
        </div>
      ) : (
        <div
          className="relative flex-1 overflow-auto"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div style={{ width: LEFT + width, minHeight: "100%" }} className="relative">
            {/* header */}
            <div
              className="sticky top-0 z-20 flex border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950"
              style={{ height: HEAD }}
            >
              <div
                className="sticky left-0 z-10 flex items-end border-r border-slate-200 bg-white px-3 pb-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 dark:border-slate-800 dark:bg-slate-950"
                style={{ width: LEFT, minWidth: LEFT }}
              >
                Topic
              </div>
              <div className="relative" style={{ width }}>
                {months.map((m) => (
                  <span
                    key={m.day}
                    className="absolute top-1 whitespace-nowrap pl-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                    style={{ left: x(m.day) }}
                  >
                    {m.label}
                  </span>
                ))}
                {header.map((h) => (
                  <span
                    key={h.day}
                    className={`absolute bottom-1 text-center text-[10px] tabular-nums ${
                      h.day === now
                        ? "font-bold text-brand-600"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                    style={{ left: x(h.day), width: scale === "days" ? dayW : undefined }}
                  >
                    {h.label}
                  </span>
                ))}
              </div>
            </div>
            {/* grid: weekends and today */}
            <div
              className="pointer-events-none absolute bottom-0"
              style={{ left: LEFT, top: HEAD, width }}
            >
              {scale === "days" &&
                Array.from({ length: days }, (_, i) => win.from + i)
                  .filter((d) => {
                    const dow = new Date(d * 86_400_000).getUTCDay();
                    return dow === 0 || dow === 6;
                  })
                  .map((d) => (
                    <div
                      key={d}
                      className="absolute bottom-0 top-0 bg-slate-50 dark:bg-slate-900/60"
                      style={{ left: x(d), width: dayW }}
                    />
                  ))}
              <div
                className="absolute bottom-0 top-0 w-0.5 bg-brand-500/70"
                style={{ left: x(now) + dayW / 2 }}
                data-testid="gantt-today"
              />
            </div>
            {/* rows */}
            <LinkArrows links={links} tasks={tasks} x={x} dayW={dayW} width={width} />
            {tasks.map((t) => {
              const selected = selection.includes(t.id);
              const left = x(t.start);
              const w = (t.end - t.start + 1) * dayW;
              return (
                <div
                  key={t.id}
                  className={`relative flex border-b border-slate-100 dark:border-slate-900 ${
                    selected ? "bg-brand-50/70 dark:bg-brand-900/20" : ""
                  }`}
                  style={{ height: ROW }}
                  data-gantt-row={t.id}
                >
                  <button
                    className="sticky left-0 z-10 flex items-center gap-2 overflow-hidden border-r border-slate-200 bg-inherit px-3 text-left text-sm dark:border-slate-800"
                    style={{
                      width: LEFT,
                      minWidth: LEFT,
                      paddingLeft: 12 + Math.min(t.depth, 6) * 10,
                    }}
                    onClick={() => {
                      doc().select([t.id]);
                      useUiStore.getState().openInspector("topic", "task");
                    }}
                    onDoubleClick={() => {
                      useViewStore.getState().setView("map");
                      revealTopic(t.id);
                    }}
                    title="Click to edit the task, double-click to show it on the map"
                  >
                    <span
                      className={`truncate ${t.done ? "text-slate-600 dark:text-slate-300 line-through" : ""}`}
                    >
                      {t.title}
                    </span>
                    {t.parent && (
                      <span className="truncate text-xs text-slate-600 dark:text-slate-300">
                        in {t.parent}
                      </span>
                    )}
                  </button>
                  <div className="relative" style={{ width }}>
                    <div
                      role="slider"
                      aria-label={`${t.title}: ${fromDay(t.start)} to ${fromDay(t.end)}`}
                      aria-valuemin={win.from}
                      aria-valuemax={win.to}
                      aria-valuenow={t.start}
                      aria-valuetext={`${fromDay(t.start)} to ${fromDay(t.end)}`}
                      tabIndex={0}
                      data-gantt-bar={t.id}
                      className={`absolute top-[7px] flex h-[22px] cursor-grab touch-none items-center overflow-hidden rounded-md text-[11px] font-medium text-white shadow-sm active:cursor-grabbing ${
                        t.done ? "bg-emerald-700" : "bg-brand-600"
                      } ${selected ? "ring-2 ring-slate-400 ring-offset-1 dark:ring-offset-slate-950" : ""}`}
                      style={{ left: left + 2, width: Math.max(w - 4, 8) }}
                      onPointerDown={(e) => onPointerDown(e, t.id, "move")}
                      onKeyDown={(e) => {
                        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                        if (!step) return;
                        e.preventDefault();
                        const kind: GanttDrag = e.shiftKey ? "end" : e.altKey ? "start" : "move";
                        const next = draggedRange(t, kind, step);
                        setDates(t.id, next.start, next.end, { push });
                      }}
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-black/20"
                        style={{ width: `${t.progress}%` }}
                      />
                      <span className="relative truncate px-2">
                        {t.done && <Check className="mr-1 inline h-3 w-3" />}
                        {w > 60 ? (t.assignee ?? `${t.progress}%`) : ""}
                      </span>
                      <div
                        className="absolute inset-y-0 left-0 w-2 cursor-ew-resize"
                        onPointerDown={(e) => onPointerDown(e, t.id, "start")}
                        data-gantt-handle="start"
                      />
                      <div
                        className="absolute inset-y-0 right-0 w-2 cursor-ew-resize"
                        onPointerDown={(e) => onPointerDown(e, t.id, "end")}
                        data-gantt-handle="end"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="shrink-0 border-t border-slate-200 px-4 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 dark:border-slate-800">
        Drag a bar to move it, drag its ends to change the start or due date. With a bar focused:
        ←/→ moves it, Shift+←/→ changes the due date, Alt+←/→ the start date. Arrows join tasks that
        wait for each other (set in the inspector&apos;s Task section); a red one starts too early.
      </p>
    </div>
  );
}
