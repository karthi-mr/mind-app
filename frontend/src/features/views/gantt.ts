/** Date maths for the Gantt view. Days are whole UTC days, stored as "YYYY-MM-DD". */
import type { SheetContent, TaskInfo } from "@/types/sheet";
import { topicsInOrder } from "./search";

const DAY_MS = 86_400_000;

/** Days since 1970-01-01 for an ISO date, or null if it isn't one. */
export function toDay(iso: string | null | undefined): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const ms = Date.UTC(
    Number(iso.slice(0, 4)),
    Number(iso.slice(5, 7)) - 1,
    Number(iso.slice(8, 10)),
  );
  return Number.isNaN(ms) ? null : Math.round(ms / DAY_MS);
}

export function fromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function today(now = new Date()): number {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS);
}

export interface GanttTask {
  id: string;
  title: string;
  /** Inclusive day range; a task with one date covers that single day. */
  start: number;
  end: number;
  progress: number;
  done: boolean;
  assignee: string | null;
  /** Title of the parent topic, for context. */
  parent: string | null;
  depth: number;
}

export function taskRange(
  task: TaskInfo | null | undefined,
): { start: number; end: number } | null {
  const s = toDay(task?.start);
  const d = toDay(task?.due);
  if (s === null && d === null) return null;
  const start = s ?? (d as number);
  const end = d ?? start;
  return start <= end ? { start, end } : { start: end, end: start };
}

/** Topics that have a start or due date, in map order. */
export function ganttTasks(sheet: SheetContent): GanttTask[] {
  const depth = (id: string) => {
    let n = 0;
    let p = sheet.topics[id]?.parentId;
    while (p) {
      n += 1;
      p = sheet.topics[p]?.parentId;
    }
    return n;
  };
  const out: GanttTask[] = [];
  for (const id of topicsInOrder(sheet)) {
    const t = sheet.topics[id];
    const range = taskRange(t?.task);
    if (!t || !range) continue;
    out.push({
      id,
      title: t.title || "Untitled",
      ...range,
      progress: t.task?.done ? 100 : (t.task?.progress ?? 0),
      done: t.task?.done ?? false,
      assignee: t.task?.assignee ?? null,
      parent: t.parentId ? (sheet.topics[t.parentId]?.title ?? null) : null,
      depth: depth(id),
    });
  }
  return out;
}

/** Visible day range: every task plus today, with some room either side. */
export function ganttWindow(
  tasks: GanttTask[],
  now: number,
  minDays = 28,
): { from: number; to: number } {
  let from = now;
  let to = now;
  for (const t of tasks) {
    from = Math.min(from, t.start);
    to = Math.max(to, t.end);
  }
  from -= 3;
  to += 7;
  if (to - from + 1 < minDays) to = from + minDays - 1;
  return { from, to };
}

export type GanttDrag = "move" | "start" | "end";

/** New dates after dragging a bar (or one of its ends) by `delta` days. */
export function draggedRange(
  range: { start: number; end: number },
  kind: GanttDrag,
  delta: number,
): { start: number; end: number } {
  if (kind === "move") return { start: range.start + delta, end: range.end + delta };
  if (kind === "start") return { start: Math.min(range.start + delta, range.end), end: range.end };
  return { start: range.start, end: Math.max(range.end + delta, range.start) };
}
