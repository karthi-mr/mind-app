/**
 * Recurring tasks: ticking one done moves it to its next date and starts it again.
 * Same rules as the server's app/services/recurrence.py.
 */
import type { Repeat, TaskInfo } from "@/types/sheet";

const DAY = 24 * 60 * 60 * 1000;
const utc = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** `day` moved on by `every` units; the 31st becomes the last day of a shorter month. */
export function stepDate(day: string, every: number, unit: Repeat["unit"]): string {
  const d = utc(day);
  if (unit === "day") return iso(new Date(d.getTime() + every * DAY));
  if (unit === "week") return iso(new Date(d.getTime() + every * 7 * DAY));
  const months = every * (unit === "year" ? 12 : 1);
  const total = d.getUTCMonth() + months;
  const year = d.getUTCFullYear() + Math.floor(total / 12);
  const month = total % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(year, month, Math.min(d.getUTCDate(), last))));
}

/** The task after ticking it done: its next date that isn't past, not done, progress 0. */
export function rollTask(task: TaskInfo, today: string): TaskInfo {
  const repeat = task.repeat;
  if (!repeat) return task;
  const due = task.due ?? today;
  let n = 1;
  let next = stepDate(due, repeat.every, repeat.unit);
  // Stepped from the original date each time, so "monthly on the 31st" keeps the 31st.
  while (next < today && n < 10_000) {
    n += 1;
    next = stepDate(due, repeat.every * n, repeat.unit);
  }
  const out: TaskInfo = { ...task, due: next, done: false, progress: 0 };
  if (task.start) {
    const shifted = iso(
      new Date(utc(task.start).getTime() + (utc(next).getTime() - utc(due).getTime())),
    );
    out.start = shifted < next ? shifted : next;
  }
  return out;
}

const UNIT_WORDS: Record<Repeat["unit"], [string, string]> = {
  day: ["day", "days"],
  week: ["week", "weeks"],
  month: ["month", "months"],
  year: ["year", "years"],
};

/** "Every week", "Every 2 months". */
export function describeRepeat(r: Repeat): string {
  const [one, many] = UNIT_WORDS[r.unit];
  return r.every === 1 ? `Every ${one}` : `Every ${r.every} ${many}`;
}

/** Today in the person's own time zone, as YYYY-MM-DD. */
export function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
