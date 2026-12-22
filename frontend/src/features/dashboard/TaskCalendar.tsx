/** A month calendar of every task with a due date, across all the maps you can open. Drag a
task to another day (or press Alt+arrow keys on it) to move its due date. */
import clsx from "clsx";
import { CalendarDays, ChevronLeft, ChevronRight, Rss } from "lucide-react";
import { type KeyboardEvent, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { type TaskItem, isoDay, useMoveTask, useTasks } from "@/api/tasks";
import { toast } from "@/components/toastStore";
import { describeRepeat } from "@/lib/recurrence";
import { monthDays } from "./calendarDays";

const DAY = 24 * 60 * 60 * 1000;
const MAX_SHOWN = 4;

const monthFormat = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** A YYYY-MM-DD day as a UTC midnight, so adding days never trips over daylight saving. */
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const addDays = (day: string, n: number) => utc(day).getTime() + n * DAY;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const keyOf = (t: TaskItem) => `${t.sheet_id}:${t.topic_id}`;
const href = (t: TaskItem) =>
  `/maps/${t.map_id}?sheet=${t.sheet_id}&topic=${encodeURIComponent(t.topic_id)}`;

export function TaskCalendar() {
  const now = new Date();
  const [month, setMonth] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [showDone, setShowDone] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const tasks = useTasks(true);
  const move = useMoveTask();
  const navigate = useNavigate();
  const today = isoDay(now);
  const days = useMemo(() => monthDays(month.year, month.month), [month]);
  const inMonth = (day: string) => utc(day).getUTCMonth() === month.month;

  const byDay = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of tasks.data ?? []) {
      if (!t.due || (t.done && !showDone)) continue;
      const day = t.due.slice(0, 10);
      map.set(day, [...(map.get(day) ?? []), t]);
    }
    return map;
  }, [tasks.data, showDone]);
  const undated = (tasks.data ?? []).filter((t) => !t.due && !t.done).length;
  const byKey = useMemo(() => new Map((tasks.data ?? []).map((t) => [keyOf(t), t])), [tasks.data]);

  const moveTo = (t: TaskItem, due: string) => {
    if (!t.can_edit) {
      toast("You can view that map but not change it", "error");
      return;
    }
    if (t.due?.slice(0, 10) === due) return;
    move.mutate(
      { sheet_id: t.sheet_id, topic_id: t.topic_id, due },
      { onError: (e) => toast(e.message, "error") },
    );
    const shown = utc(due);
    if (shown.getUTCMonth() !== month.month || shown.getUTCFullYear() !== month.year) {
      setMonth({ year: shown.getUTCFullYear(), month: shown.getUTCMonth() });
    }
  };

  const onKey = (e: KeyboardEvent, t: TaskItem) => {
    if (!e.altKey || !t.due) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const due = dayOf(addDays(t.due.slice(0, 10), step));
    moveTo(t, due);
    // Keep the keyboard on the task in its new cell.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-task-key="${CSS.escape(keyOf(t))}"]`)?.focus(),
    );
  };

  const shift = (by: number) =>
    setMonth(({ year, month: m }) => {
      const d = new Date(year, m + by, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });

  const weekdays = days.slice(0, 7).map((d) => weekdayFormat.format(utc(d)));

  return (
    <section className="min-w-0 flex-1" aria-label="Task calendar">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto flex items-center gap-3 text-4xl font-extrabold tracking-tight">
          <CalendarDays className="h-8 w-8 shrink-0 text-brand-500" aria-hidden />
          <span className="text-brand-gradient pb-1">
            {monthFormat.format(new Date(month.year, month.month, 1))}
          </span>
        </h1>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={showDone}
            onChange={(e) => setShowDone(e.target.checked)}
          />
          Show done
        </label>
        <div className="flex items-center gap-1 rounded-full bg-white p-1 shadow-card dark:bg-slate-900">
          <button
            className="btn-ghost px-2 py-1"
            aria-label="Previous month"
            onClick={() => shift(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            className="btn-ghost px-3 py-1 text-sm"
            onClick={() => setMonth({ year: now.getFullYear(), month: now.getMonth() })}
          >
            Today
          </button>
          <button className="btn-ghost px-2 py-1" aria-label="Next month" onClick={() => shift(1)}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <Link to="/settings#settings-calendar-subscription" className="btn-ghost">
          <Rss className="h-4 w-4" /> Subscribe
        </Link>
      </div>
      <p className="mb-4 text-sm text-slate-500">
        {tasks.isLoading
          ? "Loading…"
          : "Drag a task to another day to move its due date, or focus it and press Alt with an arrow key."}
        {undated > 0 && (
          <>
            {" "}
            <Link to="/maps?tasks=1" className="underline">
              {undated} open task{undated === 1 ? " has" : "s have"} no due date.
            </Link>
          </>
        )}
      </p>

      <div className="card overflow-hidden">
        <div className="grid grid-cols-7 border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800">
          {weekdays.map((w) => (
            <div key={w} className="px-2 py-2">
              {w}
            </div>
          ))}
        </div>
        <ol className="grid grid-cols-7">
          {days.map((day) => {
            const list = byDay.get(day) ?? [];
            const open = expanded === day;
            const shown = open ? list : list.slice(0, MAX_SHOWN);
            return (
              <li
                key={day}
                aria-label={`${dayLabel.format(utc(day))}${list.length ? `, ${list.length} task${list.length === 1 ? "" : "s"}` : ""}`}
                className={clsx(
                  "min-h-28 border-b border-r border-slate-100 p-1.5 dark:border-white/5",
                  !inMonth(day) && "bg-slate-50/70 dark:bg-white/[0.02]",
                  over === day && "bg-brand-50 dark:bg-brand-500/10",
                )}
                data-day={day}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes("application/x-mindforge-task")) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setOver(day);
                }}
                onDragLeave={() => setOver((d) => (d === day ? null : d))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const t = byKey.get(e.dataTransfer.getData("application/x-mindforge-task"));
                  if (t) moveTo(t, day);
                }}
              >
                <div
                  className={clsx(
                    "mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                    day === today
                      ? "bg-brand-gradient text-white"
                      : inMonth(day)
                        ? "text-slate-700 dark:text-slate-200"
                        : "text-slate-400",
                  )}
                >
                  {utc(day).getUTCDate()}
                </div>
                <ul className="space-y-1">
                  {shown.map((t) => {
                    const overdue = !t.done && day < today;
                    return (
                      <li key={keyOf(t)}>
                        <button
                          data-task-key={keyOf(t)}
                          draggable={t.can_edit}
                          onDragStart={(e) => {
                            e.dataTransfer.setData("application/x-mindforge-task", keyOf(t));
                            e.dataTransfer.effectAllowed = "move";
                          }}
                          onKeyDown={(e) => onKey(e, t)}
                          onClick={() => navigate(href(t))}
                          title={`${t.title} · ${t.map_title}`}
                          aria-label={`${t.title}, ${t.map_title}${t.done ? ", done" : overdue ? ", overdue" : ""}${t.repeat ? `, ${describeRepeat(t.repeat).toLowerCase()}` : ""}`}
                          className={clsx(
                            "block w-full truncate rounded-md px-1.5 py-0.5 text-left text-xs font-medium",
                            t.done
                              ? "bg-slate-100 text-slate-500 line-through dark:bg-white/5"
                              : overdue
                                ? "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300"
                                : "bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200",
                            t.can_edit && "cursor-grab active:cursor-grabbing",
                          )}
                        >
                          {t.repeat ? "↻ " : ""}
                          {t.title}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {list.length > MAX_SHOWN && (
                  <button
                    className="mt-1 text-xs font-medium text-slate-500 underline"
                    onClick={() => setExpanded(open ? null : day)}
                  >
                    {open ? "Show fewer" : `${list.length - MAX_SHOWN} more`}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
