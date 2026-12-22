/**
 * Three-way merge of a sheet for live editing: `base` is the content last in sync with the
 * server, `local` has this tab's unsaved edits, `remote` is what someone else just saved.
 *
 * - Topics merge field by field: a field this tab changed keeps its value, any other field
 *   takes the remote one. Child lists merge so both sides' additions and removals survive.
 * - A deletion on either side wins. Topics added under a deleted topic move to its nearest
 *   surviving ancestor (or the central topic), so nobody's new work disappears.
 * - Lists of items (relationships, boundaries, slides, ideas…) merge by id, item by item.
 * - `repairSheet` then makes the result valid by the server's tree rules.
 */
import type { SheetContent, Topic } from "@/types/sheet";

type Json = unknown;

export function deepEqual(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  const ao = a as Record<string, Json>;
  const bo = b as Record<string, Json>;
  // Treat a missing key and an undefined one alike.
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) {
    if (!deepEqual(ao[k], bo[k])) return false;
  }
  return true;
}

/** A value this side changed keeps its value; otherwise take theirs. */
function pick<T>(base: T, local: T, remote: T): T {
  return deepEqual(local, base) ? remote : local;
}

/** Merge two edits of an ordered list of unique ids. */
export function mergeIdList(base: string[], local: string[], remote: string[]): string[] {
  if (deepEqual(local, base)) return remote;
  if (deepEqual(remote, base)) return local;
  const baseSet = new Set(base);
  const localSet = new Set(local);
  const removedLocally = new Set(base.filter((id) => !localSet.has(id)));
  const out = remote.filter((id) => !removedLocally.has(id));
  // Our additions go after the item they follow locally (or first, if they lead).
  local.forEach((id, index) => {
    if (baseSet.has(id) || out.includes(id)) return;
    let at = 0;
    for (let i = index - 1; i >= 0; i--) {
      const found = out.indexOf(local[i] as string);
      if (found >= 0) {
        at = found + 1;
        break;
      }
    }
    out.splice(at, 0, id);
  });
  return out;
}

interface WithId {
  id: string;
}

/** Merge lists of items that carry an id: whole items, in the remote order plus our additions. */
export function mergeById<T extends WithId>(base: T[], local: T[], remote: T[]): T[] {
  const byId = (list: T[]) => new Map(list.map((item) => [item.id, item]));
  const b = byId(base);
  const l = byId(local);
  const r = byId(remote);
  const order = mergeIdList(
    base.map((x) => x.id),
    local.map((x) => x.id),
    remote.map((x) => x.id),
  );
  const out: T[] = [];
  for (const id of order) {
    const bi = b.get(id);
    const li = l.get(id);
    const ri = r.get(id);
    if (bi && (!li || !ri)) continue; // deleted on one side
    if (li && ri) out.push(bi ? pick(bi, li, ri) : li);
    else if (li) out.push(li);
    else if (ri) out.push(ri);
  }
  return out;
}

/** Merge custom field values one by one, so two people can fill in different fields. */
function mergeValues<T>(
  base: Record<string, T>,
  local: Record<string, T>,
  remote: Record<string, T>,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const value = pick(base[key], local[key], remote[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function mergeTopic(base: Topic | undefined, local: Topic, remote: Topic): Topic {
  if (!base) return local; // both added the same id: unlikely, keep ours
  const out = { ...remote } as Record<string, Json>;
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  const b = base as unknown as Record<string, Json>;
  const l = local as unknown as Record<string, Json>;
  const r = remote as unknown as Record<string, Json>;
  for (const key of keys) {
    if (key === "children") {
      out.children = mergeIdList(base.children, local.children, remote.children);
    } else if (key === "comments") {
      out.comments = mergeById(base.comments ?? [], local.comments ?? [], remote.comments ?? []);
    } else if (key === "fields") {
      out.fields = mergeValues(base.fields ?? {}, local.fields ?? {}, remote.fields ?? {});
    } else {
      out[key] = pick(b[key], l[key], r[key]);
    }
  }
  return out as unknown as Topic;
}

export function mergeSheets(
  base: SheetContent,
  local: SheetContent,
  remote: SheetContent,
): SheetContent {
  if (deepEqual(local, base)) return remote;
  if (deepEqual(remote, base)) return local;

  const topics: Record<string, Topic> = {};
  const ids = new Set([
    ...Object.keys(base.topics),
    ...Object.keys(local.topics),
    ...Object.keys(remote.topics),
  ]);
  for (const id of ids) {
    const b = base.topics[id];
    const l = local.topics[id];
    const r = remote.topics[id];
    if (b && (!l || !r)) continue; // deleted on one side
    if (l && r) topics[id] = mergeTopic(b, l, r);
    else if (l) topics[id] = l;
    else if (r) topics[id] = r;
  }

  const merged: SheetContent = {
    ...remote,
    schemaVersion: remote.schemaVersion,
    rootTopicId: remote.rootTopicId,
    structure: pick(base.structure, local.structure, remote.structure),
    theme: pick(base.theme, local.theme, remote.theme),
    topics,
    relationships: mergeById(base.relationships, local.relationships, remote.relationships),
    boundaries: mergeById(base.boundaries, local.boundaries, remote.boundaries),
    summaries: mergeById(base.summaries, local.summaries, remote.summaries),
    callouts: mergeById(base.callouts, local.callouts, remote.callouts),
    pitch: {
      ...remote.pitch,
      slides: mergeById(base.pitch.slides, local.pitch.slides, remote.pitch.slides),
    },
    floatingTopicIds: mergeIdList(
      base.floatingTopicIds,
      local.floatingTopicIds,
      remote.floatingTopicIds,
    ),
  };
  if (local.fields || remote.fields)
    merged.fields = mergeById(base.fields ?? [], local.fields ?? [], remote.fields ?? []);
  const lb = local.brainstorm;
  const rb = remote.brainstorm;
  if (lb || rb) {
    const empty = { ideas: [], groups: [] };
    const bb = base.brainstorm ?? empty;
    merged.brainstorm = {
      ideas: mergeById(bb.ideas, (lb ?? empty).ideas, (rb ?? empty).ideas),
      groups: mergeById(bb.groups, (lb ?? empty).groups, (rb ?? empty).groups),
    };
  }
  return repairSheet(merged, [base, local, remote]);
}

/**
 * Make a sheet valid by the server's rules: one tree per root, every child's parentId
 * matching, no cycles, and every item pointing at topics that exist. `history` holds earlier
 * versions, used to find where a topic whose parent is gone should move to.
 */
export function repairSheet(input: SheetContent, history: SheetContent[] = []): SheetContent {
  let sheet = input;
  for (let pass = 0; pass < 3; pass++) {
    const [next, changedItems] = repairOnce(sheet, history);
    sheet = next;
    if (!changedItems) break;
  }
  return sheet;
}

function repairOnce(input: SheetContent, history: SheetContent[]): [SheetContent, boolean] {
  const topics: Record<string, Topic> = {};
  for (const [id, t] of Object.entries(input.topics)) topics[id] = { ...t };
  const rootId = input.rootTopicId;
  const root = topics[rootId];
  if (!root) return [input, false]; // nothing sensible to do; the server will refuse it
  root.parentId = null;

  const summaries = input.summaries.filter((s) => topics[s.parentId] && topics[s.topicId]);
  const callouts = input.callouts.filter((c) => topics[c.topicId] && topics[c.calloutTopicId]);
  const floating = [...new Set(input.floatingTopicIds)].filter((id) => topics[id] && id !== rootId);
  const detached = new Set([
    rootId,
    ...floating,
    ...summaries.map((s) => s.topicId),
    ...callouts.map((c) => c.calloutTopicId),
  ]);
  for (const id of detached) {
    const t = topics[id];
    if (t) t.parentId = null;
  }

  // Where a topic should hang when its parent is gone: the nearest ancestor that survives.
  const fallbackParent = (id: string): string => {
    let cur: string | null | undefined = id;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      let parent: string | null | undefined;
      for (const h of history) {
        parent = h.topics[cur]?.parentId;
        if (parent) break;
      }
      if (parent && topics[parent] && parent !== id) return parent;
      cur = parent;
    }
    return rootId;
  };

  for (const [id, t] of Object.entries(topics)) {
    if (detached.has(id)) continue;
    if (!t.parentId || !topics[t.parentId] || t.parentId === id) {
      t.parentId = fallbackParent(id);
    }
  }
  // Break cycles: walking up from any topic must end at a detached root.
  for (const id of Object.keys(topics)) {
    const path = new Set<string>();
    let cur: string | null = id;
    while (cur && !detached.has(cur)) {
      if (path.has(cur)) {
        (topics[cur] as Topic).parentId = rootId;
        break;
      }
      path.add(cur);
      cur = topics[cur]?.parentId ?? null;
    }
  }
  // Children lists follow the parentIds: keep the merged order, then any others.
  const kids = new Map<string, string[]>();
  for (const [id, t] of Object.entries(topics)) {
    if (detached.has(id) || !t.parentId) continue;
    const list = kids.get(t.parentId) ?? [];
    list.push(id);
    kids.set(t.parentId, list);
  }
  for (const [id, t] of Object.entries(topics)) {
    const mine = new Set(kids.get(id) ?? []);
    const ordered = [...new Set(t.children)].filter((c) => mine.has(c));
    const rest = [...mine].filter((c) => !ordered.includes(c)).sort();
    t.children = [...ordered, ...rest];
  }

  let changedItems = false;
  const clamp = <T extends { parentId: string; range: [number, number] }>(items: T[]): T[] => {
    const out: T[] = [];
    for (const item of items) {
      const count = topics[item.parentId]?.children.length ?? 0;
      if (count === 0) {
        changedItems = true;
        continue;
      }
      const last = Math.min(Math.max(item.range[1], 0), count - 1);
      const first = Math.min(Math.max(item.range[0], 0), last);
      out.push(
        first === item.range[0] && last === item.range[1]
          ? item
          : { ...item, range: [first, last] as [number, number] },
      );
    }
    return out;
  };

  const sheet: SheetContent = {
    ...input,
    topics,
    floatingTopicIds: floating,
    summaries: clamp(summaries),
    callouts,
    boundaries: clamp(input.boundaries.filter((b) => topics[b.parentId])),
    relationships: input.relationships.filter((r) => topics[r.from] && topics[r.to]),
    pitch: { ...input.pitch, slides: input.pitch.slides.filter((s) => topics[s.topicId]) },
  };
  return [sheet, changedItems];
}
