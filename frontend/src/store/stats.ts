/** Counts and progress totals for a sheet or one branch of it. */
import type { SheetContent } from "@/types/sheet";

export interface TopicStats {
  topics: number;
  notes: number;
  labels: number;
  links: number;
  attachments: number;
  tasks: number;
  done: number;
  /** Average task progress, 0–100 (a done task counts as 100); null with no tasks. */
  progress: number | null;
  /** Words in topic titles, a rough measure of size. */
  words: number;
}

/** Stats for the branch under `rootId` (the whole sheet, floating topics included, by default). */
export function topicStats(sheet: SheetContent, rootId: string = sheet.rootTopicId): TopicStats {
  const ids: string[] = [];
  if (rootId === sheet.rootTopicId) {
    ids.push(...Object.keys(sheet.topics));
  } else {
    const stack = [rootId];
    while (stack.length) {
      const id = stack.pop()!;
      const t = sheet.topics[id];
      if (!t) continue;
      ids.push(id);
      stack.push(...t.children);
    }
  }
  const s: TopicStats = {
    topics: 0,
    notes: 0,
    labels: 0,
    links: 0,
    attachments: 0,
    tasks: 0,
    done: 0,
    progress: null,
    words: 0,
  };
  let progressSum = 0;
  for (const id of ids) {
    const t = sheet.topics[id];
    if (!t) continue;
    s.topics += 1;
    if (t.notes?.text.trim()) s.notes += 1;
    s.labels += t.labels.length;
    if (t.hyperlink) s.links += 1;
    s.attachments += t.attachments.length;
    s.words += t.title.split(/\s+/).filter(Boolean).length;
    if (t.task) {
      s.tasks += 1;
      if (t.task.done) s.done += 1;
      progressSum += t.task.done ? 100 : Math.max(0, Math.min(100, t.task.progress ?? 0));
    }
  }
  if (s.tasks) s.progress = Math.round(progressSum / s.tasks);
  return s;
}
