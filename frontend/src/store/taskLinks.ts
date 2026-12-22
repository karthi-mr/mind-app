/**
 * Links between tasks: "B waits for A". Links to a topic that is gone, or that is no longer a
 * task, are ignored everywhere, so deleting a topic never needs a clean-up.
 */
import type { SheetContent, TaskInfo } from "@/types/sheet";

const DAY_MS = 86_400_000;
const dayOf = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const isoOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The tasks `id` waits for that still exist. */
export function waitsFor(s: SheetContent, id: string): string[] {
  const after = s.topics[id]?.task?.after ?? [];
  return after.filter((other) => other !== id && !!s.topics[other]?.task);
}

/** The unfinished tasks holding `id` up. */
export function blockersOf(s: SheetContent, id: string): string[] {
  return waitsFor(s, id).filter((other) => !s.topics[other]?.task?.done);
}

/** Every task waiting, directly or through others, for each task: id → those right after it. */
function followers(s: SheetContent): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const id of Object.keys(s.topics)) {
    for (const before of waitsFor(s, id)) out.set(before, [...(out.get(before) ?? []), id]);
  }
  return out;
}

/** Everything that waits for `id`, directly or not (without `id` itself). */
export function allFollowers(s: SheetContent, id: string): Set<string> {
  const next = followers(s);
  const seen = new Set<string>();
  const queue = [...(next.get(id) ?? [])];
  while (queue.length) {
    const cur = queue.pop() as string;
    if (cur === id || seen.has(cur)) continue;
    seen.add(cur);
    queue.push(...(next.get(cur) ?? []));
  }
  return seen;
}

/** Whether making `id` wait for `before` would make them wait for each other in a loop. */
export function wouldLoop(s: SheetContent, id: string, before: string): boolean {
  return id === before || allFollowers(s, id).has(before);
}

export function addWait(s: SheetContent, id: string, before: string): boolean {
  const task = s.topics[id]?.task;
  if (!task || !s.topics[before]?.task || wouldLoop(s, id, before)) return false;
  const kept = waitsFor(s, id);
  if (kept.includes(before) || kept.length >= 50) return false;
  task.after = [...kept, before];
  return true;
}

export function removeWait(s: SheetContent, id: string, before: string): void {
  const task = s.topics[id]?.task;
  if (task?.after) task.after = task.after.filter((x) => x !== before);
}

const startOf = (t: TaskInfo) => t.start ?? t.due ?? null;
const endOf = (t: TaskInfo) => t.due ?? t.start ?? null;

/**
 * After `id` moved: tasks that wait for it, and those waiting for them, move later so each
 * starts the day after everything it waits for ends. Nothing moves earlier, and tasks that are
 * done or have no dates stay as they are. Returns the ids that moved.
 */
export function pushFollowers(s: SheetContent, id: string): string[] {
  const next = followers(s);
  const affected = allFollowers(s, id);
  // Work in dependency order: a task is ready once every affected task it waits for is placed.
  const waiting = new Map(
    [...affected].map((f) => [f, waitsFor(s, f).filter((b) => affected.has(b)).length]),
  );
  const ready = [...affected].filter((f) => waiting.get(f) === 0);
  const moved: string[] = [];
  while (ready.length) {
    const cur = ready.shift() as string;
    const task = s.topics[cur]?.task;
    const start = task && startOf(task);
    if (task && start && !task.done) {
      const ends = waitsFor(s, cur)
        .map((b) => s.topics[b]?.task)
        .map((t) => (t ? endOf(t) : null))
        .filter((d): d is string => !!d)
        .map(dayOf);
      const shift = Math.max(...ends, -Infinity) + 1 - dayOf(start);
      if (Number.isFinite(shift) && shift > 0) {
        if (task.start) task.start = isoOf(dayOf(task.start) + shift);
        if (task.due) task.due = isoOf(dayOf(task.due) + shift);
        moved.push(cur);
      }
    }
    for (const f of next.get(cur) ?? []) {
      if (!waiting.has(f)) continue;
      const left = (waiting.get(f) as number) - 1;
      waiting.set(f, left);
      if (left === 0) ready.push(f);
    }
  }
  return moved;
}
