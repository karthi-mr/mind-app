/** Counts for a map or sheet, and its most-used words (for the word cloud). */
import type { SheetContent } from "@/types/sheet";

export interface MapStats {
  topics: number;
  words: number;
  /** Levels below the central topic. */
  depth: number;
  notes: number;
  tasks: number;
  tasksDone: number;
  images: number;
  links: number;
  comments: number;
  attachments: number;
  labels: [string, number][];
  words_top: [string, number][];
}

// Common English words that tell you nothing about a map.
const STOP = new Set(
  `a about above after again all also am an and any are as at be because been before being
  below between both but by can could did do does doing down during each few for from further
  had has have having he her here hers him his how i if in into is it its itself just let me
  more most my no nor not now of off on once only or other our ours out over own same she
  should so some such than that the their theirs them then there these they this those
  through to too under until up very was we were what when where which while who whom why
  will with would you your yours new untitled topic main subtopic central`.split(/\s+/),
);

/** Lower-case words of 3+ letters, numbers and stop words left out. */
export function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}][\p{L}\p{N}'’-]*/gu) ?? [])
    .map((w) => w.replace(/['’-]+$/u, ""))
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

function top(counts: Map<string, number>, n: number): [string, number][] {
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}

export function computeStats(sheets: SheetContent[], topWords = 40): MapStats {
  const s: MapStats = {
    topics: 0,
    words: 0,
    depth: 0,
    notes: 0,
    tasks: 0,
    tasksDone: 0,
    images: 0,
    links: 0,
    comments: 0,
    attachments: 0,
    labels: [],
    words_top: [],
  };
  const labels = new Map<string, number>();
  const words = new Map<string, number>();
  for (const sheet of sheets) {
    // Depth by walking from the central topic (iteratively; maps can be deep).
    const stack: [string, number][] = [[sheet.rootTopicId, 0]];
    const seen = new Set<string>();
    while (stack.length) {
      const [id, d] = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      s.depth = Math.max(s.depth, d);
      for (const c of sheet.topics[id]?.children ?? []) stack.push([c, d + 1]);
    }
    for (const t of Object.values(sheet.topics)) {
      s.topics += 1;
      const ws = wordsOf(t.title ?? "");
      s.words += (t.title ?? "").split(/\s+/).filter(Boolean).length;
      for (const w of ws) words.set(w, (words.get(w) ?? 0) + 1);
      if (t.notes?.text?.trim()) {
        s.notes += 1;
        s.words += t.notes.text.split(/\s+/).filter(Boolean).length;
        for (const w of wordsOf(t.notes.text)) words.set(w, (words.get(w) ?? 0) + 1);
      }
      if (t.task) {
        s.tasks += 1;
        if (t.task.done) s.tasksDone += 1;
      }
      if (t.image) s.images += 1;
      if (t.hyperlink) s.links += 1;
      s.comments += t.comments?.length ?? 0;
      s.attachments += t.attachments?.length ?? 0;
      for (const l of t.labels ?? []) labels.set(l, (labels.get(l) ?? 0) + 1);
    }
  }
  s.labels = top(labels, 20);
  s.words_top = top(words, topWords);
  return s;
}
