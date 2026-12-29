/** Who has how much to do, week by week. A task counts in every week it runs through. */
import type { TaskItem } from "@/api/tasks";

const DAY = 24 * 60 * 60 * 1000;
const at = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The Monday of `day`'s week, `weeks` later (or earlier). */
export function weekOf(day: string, weeks = 0): string {
  const ms = at(day);
  const sinceMonday = (new Date(ms).getUTCDay() + 6) % 7;
  return dayOf(ms + (weeks * 7 - sinceMonday) * DAY);
}

export interface PersonLoad {
  /** Lower-cased name; "" for tasks nobody has. */
  key: string;
  name: string;
  overdue: TaskItem[];
  /** One list per week asked for. */
  weeks: TaskItem[][];
  undated: TaskItem[];
  /** Every open task, including ones outside the weeks shown. */
  total: number;
}

/**
 * One row per person, by name, then the tasks nobody has. `people` get a row even without
 * tasks, so it shows who is free. Names match whatever their capitals.
 */
export function personLoads(
  tasks: TaskItem[],
  people: string[],
  weeks: string[],
  today: string,
): PersonLoad[] {
  const rows = new Map<string, PersonLoad>();
  const rowFor = (name: string) => {
    const key = name.trim().toLowerCase();
    let row = rows.get(key);
    if (!row) {
      row = {
        key,
        name: name.trim() || "Nobody yet",
        overdue: [],
        weeks: weeks.map(() => []),
        undated: [],
        total: 0,
      };
      rows.set(key, row);
    }
    return row;
  };
  for (const p of people) rowFor(p);
  for (const t of tasks) {
    if (t.done) continue;
    const row = rowFor(t.assignee ?? "");
    row.total++;
    const due = (t.due ?? t.start)?.slice(0, 10);
    if (!due) row.undated.push(t);
    else if (t.due && due < today) row.overdue.push(t);
    else {
      const start = (t.start ?? due).slice(0, 10);
      weeks.forEach((monday, i) => {
        if (start < weekOf(monday, 1) && due >= monday) row.weeks[i]!.push(t);
      });
    }
  }
  return [...rows.values()].sort((a, b) =>
    a.key === "" ? 1 : b.key === "" ? -1 : a.name.localeCompare(b.name),
  );
}

const LIMIT_KEY = "mindforge.workloadLimit";
export const DEFAULT_LIMIT = 5;

/** How many tasks a week is a full week, as chosen on this browser. */
export function savedLimit(): number {
  const n = Number(localStorage.getItem(LIMIT_KEY));
  return Number.isInteger(n) && n >= 1 && n <= 99 ? n : DEFAULT_LIMIT;
}
export const saveLimit = (n: number) => localStorage.setItem(LIMIT_KEY, String(n));
