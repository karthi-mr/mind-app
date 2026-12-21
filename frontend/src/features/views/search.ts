/**
 * Find & replace, filters and drill-down as pure functions over a sheet, so they can run on
 * any sheet (Phase 7 adds more sheets per map).
 */
import type { SheetContent, Topic } from "@/types/sheet";

/** Every topic in reading order: the tree, then floating topics, then summaries and callouts. */
export function topicsInOrder(sheet: SheetContent): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    const t = sheet.topics[id];
    if (!t || seen.has(id)) return;
    seen.add(id);
    out.push(id);
    t.children.forEach(walk);
  };
  walk(sheet.rootTopicId);
  sheet.floatingTopicIds.forEach(walk);
  sheet.summaries.forEach((s) => walk(s.topicId));
  sheet.callouts.forEach((c) => walk(c.calloutTopicId));
  return out;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function matcher(query: string, matchCase: boolean): RegExp | null {
  if (!query) return null;
  return new RegExp(escapeRegExp(query), matchCase ? "g" : "gi");
}

/** Where a topic matches: its title, a label, or its notes. */
export function topicMatches(t: Topic, re: RegExp): boolean {
  const test = (s: string) => {
    re.lastIndex = 0;
    return re.test(s);
  };
  return test(t.title) || t.labels.some(test) || (t.notes ? test(t.notes.text) : false);
}

export function findMatches(sheet: SheetContent, query: string, matchCase: boolean): string[] {
  const re = matcher(query, matchCase);
  if (!re) return [];
  return topicsInOrder(sheet).filter((id) => {
    const t = sheet.topics[id];
    return t ? topicMatches(t, re) : false;
  });
}

/**
 * Replace in a topic's title and labels (notes are searched but not rewritten, so their
 * formatting is never damaged). Returns how many replacements were made.
 */
export function replaceInTopic(
  t: Topic,
  query: string,
  replacement: string,
  matchCase: boolean,
): number {
  const re = matcher(query, matchCase);
  if (!re) return 0;
  let count = 0;
  const swap = (s: string) =>
    s.replace(re, () => {
      count += 1;
      return replacement;
    });
  t.title = swap(t.title);
  t.labels = [
    ...new Set(
      t.labels
        .map(swap)
        .map((l) => l.trim())
        .filter(Boolean),
    ),
  ];
  return count;
}

export function replaceAll(
  sheet: SheetContent,
  query: string,
  replacement: string,
  matchCase: boolean,
): number {
  let total = 0;
  for (const id of topicsInOrder(sheet)) {
    const t = sheet.topics[id];
    if (t) total += replaceInTopic(t, query, replacement, matchCase);
  }
  return total;
}

/** Topics that carry any of the markers or any of the labels. */
export function filterMatches(
  sheet: SheetContent,
  markers: string[],
  labels: string[],
): Set<string> {
  const out = new Set<string>();
  for (const t of Object.values(sheet.topics)) {
    if (t.markers.some((m) => markers.includes(m)) || t.labels.some((l) => labels.includes(l)))
      out.add(t.id);
  }
  return out;
}

/** Markers and labels used anywhere in the sheet, for the filter menu. */
export function usedMarkersAndLabels(sheet: SheetContent): { markers: string[]; labels: string[] } {
  const markers = new Set<string>();
  const labels = new Set<string>();
  for (const t of Object.values(sheet.topics)) {
    t.markers.forEach((m) => markers.add(m));
    t.labels.forEach((l) => labels.add(l));
  }
  return { markers: [...markers].sort(), labels: [...labels].sort((a, b) => a.localeCompare(b)) };
}

/**
 * The sheet as seen when drilled into `rootId`: that topic becomes the centre and nothing
 * outside its branch is laid out. A shallow view: topics are shared, not copied.
 */
export function drilledSheet(sheet: SheetContent, rootId: string | null): SheetContent {
  if (!rootId || rootId === sheet.rootTopicId || !(rootId in sheet.topics)) return sheet;
  const inside = new Set<string>();
  const walk = (id: string) => {
    inside.add(id);
    sheet.topics[id]?.children.forEach(walk);
  };
  walk(rootId);
  const root = sheet.topics[rootId] as Topic;
  return {
    ...sheet,
    rootTopicId: rootId,
    // The drilled topic is always expanded and never nudged.
    topics: { ...sheet.topics, [rootId]: { ...root, collapsed: false, offset: null } },
    floatingTopicIds: [],
    relationships: sheet.relationships.filter((r) => inside.has(r.from) && inside.has(r.to)),
    boundaries: sheet.boundaries.filter((b) => inside.has(b.parentId)),
    summaries: sheet.summaries.filter((s) => inside.has(s.parentId)),
    callouts: sheet.callouts.filter((c) => inside.has(c.topicId)),
  };
}

/** Path from the central topic down to `id` (inclusive), for the drill-down breadcrumb. */
export function pathTo(sheet: SheetContent, id: string): string[] {
  const out: string[] = [];
  let cur: string | null | undefined = id;
  while (cur) {
    out.unshift(cur);
    cur = sheet.topics[cur]?.parentId;
  }
  return out;
}
