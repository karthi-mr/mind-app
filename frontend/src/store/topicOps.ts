/**
 * Pure tree operations on SheetContent. They mutate the object they are given, which is
 * meant to be an Immer draft (see documentStore.commit), or a fresh object in tests.
 */
import { defaultTopicFields } from "@/types/migrations";
import { SCHEMA_VERSION, type Point, type SheetContent, type Topic } from "@/types/sheet";

export function newTopicId(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `t_${rand}`;
}

export function createTopic(id: string, title: string, parentId: string | null): Topic {
  return { ...defaultTopicFields(), id, title, parentId };
}

export function blankSheet(rootTitle = "Central Topic"): SheetContent {
  return {
    schemaVersion: SCHEMA_VERSION,
    rootTopicId: "t_root",
    structure: { type: "mindmap", variant: "balanced" },
    theme: { id: "aurora-light", overrides: {} },
    topics: { t_root: createTopic("t_root", rootTitle, null) },
    relationships: [],
    boundaries: [],
    summaries: [],
    callouts: [],
    pitch: { slides: [] },
    floatingTopicIds: [],
    brainstorm: { ideas: [], groups: [] },
  };
}

export function getTopic(s: SheetContent, id: string): Topic {
  const t = s.topics[id];
  if (!t) throw new Error(`Unknown topic ${id}`);
  return t;
}

export function isRoot(s: SheetContent, id: string): boolean {
  return s.rootTopicId === id;
}

export function depthOf(s: SheetContent, id: string): number {
  let depth = 0;
  let cur = s.topics[id];
  while (cur?.parentId) {
    depth++;
    cur = s.topics[cur.parentId];
  }
  return depth;
}

/** `ancestor` is `id` itself or one of its ancestors. */
export function isAncestorOrSelf(s: SheetContent, ancestor: string, id: string): boolean {
  let cur: string | null = id;
  while (cur) {
    if (cur === ancestor) return true;
    cur = s.topics[cur]?.parentId ?? null;
  }
  return false;
}

/** All ids in the subtree, root first (depth-first, in child order). */
export function subtreeIds(s: SheetContent, id: string): string[] {
  const out: string[] = [];
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop() as string;
    const t = s.topics[cur];
    if (!t) continue;
    out.push(cur);
    for (let i = t.children.length - 1; i >= 0; i--) stack.push(t.children[i] as string);
  }
  return out;
}

/** Drop ids whose ancestor is also in the list; keep document order of the rest. */
export function topLevelOnly(s: SheetContent, ids: string[]): string[] {
  const set = new Set(ids);
  return ids.filter((id) => {
    let p = s.topics[id]?.parentId ?? null;
    while (p) {
      if (set.has(p)) return false;
      p = s.topics[p]?.parentId ?? null;
    }
    return id in s.topics;
  });
}

export function addChild(
  s: SheetContent,
  parentId: string,
  id: string,
  title = "Subtopic",
  index?: number,
): void {
  const parent = getTopic(s, parentId);
  s.topics[id] = createTopic(id, title, parentId);
  const at = index === undefined ? parent.children.length : clamp(index, 0, parent.children.length);
  parent.children.splice(at, 0, id);
  parent.collapsed = false;
}

/** Sibling of `refId`; for the root (or a floating topic) this adds a child instead. */
export function addSibling(
  s: SheetContent,
  refId: string,
  id: string,
  where: "before" | "after" = "after",
  title?: string,
): void {
  const ref = getTopic(s, refId);
  if (!ref.parentId) {
    addChild(s, refId, id, title ?? (isRoot(s, refId) ? "Main Topic" : "Subtopic"));
    return;
  }
  const parent = getTopic(s, ref.parentId);
  const idx = parent.children.indexOf(refId);
  addChild(
    s,
    parent.id,
    id,
    title ?? defaultTitle(s, parent.id),
    where === "after" ? idx + 1 : idx,
  );
}

export function defaultTitle(s: SheetContent, parentId: string): string {
  return isRoot(s, parentId) ? "Main Topic" : "Subtopic";
}

/** Put a new topic between `refId` and its parent. */
export function insertParent(s: SheetContent, refId: string, id: string, title = "Topic"): boolean {
  const ref = getTopic(s, refId);
  if (!ref.parentId) return false;
  const parent = getTopic(s, ref.parentId);
  const idx = parent.children.indexOf(refId);
  const inserted = createTopic(id, title, parent.id);
  inserted.children = [refId];
  s.topics[id] = inserted;
  parent.children[idx] = id;
  ref.parentId = id;
  return true;
}

/** Move a topic up one level: it becomes the next sibling of its parent. */
export function promote(s: SheetContent, id: string): boolean {
  const t = getTopic(s, id);
  const parent = t.parentId ? s.topics[t.parentId] : undefined;
  if (!parent?.parentId) return false;
  const grand = getTopic(s, parent.parentId);
  return moveTopic(s, id, grand.id, grand.children.indexOf(parent.id) + 1);
}

/**
 * Move `id` under `newParentId` at `index` (index in the parent's children *before* the move).
 * Refuses to move the root or to move a topic into its own subtree.
 */
export function moveTopic(
  s: SheetContent,
  id: string,
  newParentId: string,
  index?: number,
): boolean {
  const t = getTopic(s, id);
  if (isAncestorOrSelf(s, id, newParentId)) return false;
  if (!t.parentId) {
    // A floating topic joins the tree.
    if (!s.floatingTopicIds.includes(id)) return false;
    s.floatingTopicIds = s.floatingTopicIds.filter((f) => f !== id);
    t.isFloating = false;
    t.position = null;
    const parent = getTopic(s, newParentId);
    parent.children.splice(
      clamp(index ?? parent.children.length, 0, parent.children.length),
      0,
      id,
    );
    t.parentId = parent.id;
    parent.collapsed = false;
    return true;
  }
  const oldParent = getTopic(s, t.parentId);
  const newParent = getTopic(s, newParentId);
  const oldIdx = oldParent.children.indexOf(id);
  let at = index === undefined ? newParent.children.length : index;
  if (oldParent.id === newParent.id && oldIdx < at) at -= 1;
  oldParent.children.splice(oldIdx, 1);
  newParent.children.splice(clamp(at, 0, newParent.children.length), 0, id);
  t.parentId = newParent.id;
  newParent.collapsed = false;
  fitGroups(s);
  return true;
}

/**
 * Remove topics and their subtrees (the root is never removed). Returns the id that should
 * be selected next: the next sibling, else the previous one, else the parent.
 */
export function removeTopics(s: SheetContent, ids: string[]): string | null {
  let next: string | null = null;
  const removed = new Set<string>();
  // Filter the root out first: otherwise it would "contain" every other selected topic.
  const candidates = ids.filter((id) => !isRoot(s, id));
  for (const id of topLevelOnly(s, candidates)) {
    const t = s.topics[id];
    if (!t) continue;
    if (t.parentId) {
      const parent = getTopic(s, t.parentId);
      const idx = parent.children.indexOf(id);
      parent.children.splice(idx, 1);
      next = parent.children[idx] ?? parent.children[idx - 1] ?? parent.id;
    } else {
      s.floatingTopicIds = s.floatingTopicIds.filter((f) => f !== id);
      next =
        s.summaries.find((x) => x.topicId === id)?.parentId ??
        s.callouts.find((c) => c.calloutTopicId === id)?.topicId ??
        s.rootTopicId;
    }
    for (const sub of subtreeIds(s, id)) {
      removed.add(sub);
      delete s.topics[sub];
    }
  }
  if (removed.size) cleanReferences(s, removed);
  return next && next in s.topics ? next : s.rootTopicId;
}

/** Drop relationships/groups pointing at removed topics; clamp ranges to remaining children. */
function cleanReferences(s: SheetContent, removed: Set<string>): void {
  for (const t of Object.values(s.topics)) {
    if (t.hyperlink?.kind === "topic" && removed.has(t.hyperlink.target)) t.hyperlink = null;
  }
  s.relationships = s.relationships.filter((r) => !removed.has(r.from) && !removed.has(r.to));
  // A callout goes with its host topic, and with its own bubble topic.
  for (const c of s.callouts) {
    if (removed.has(c.topicId) && !removed.has(c.calloutTopicId)) {
      for (const sub of subtreeIds(s, c.calloutTopicId)) delete s.topics[sub];
    }
  }
  s.callouts = s.callouts.filter((c) => c.topicId in s.topics && c.calloutTopicId in s.topics);
  s.summaries = s.summaries.filter((g) => g.topicId in s.topics);
  fitGroups(s);
}

export function setTitle(s: SheetContent, id: string, title: string): void {
  getTopic(s, id).title = title;
}

export function setCollapsed(s: SheetContent, id: string, collapsed: boolean): void {
  const t = getTopic(s, id);
  if (t.children.length > 0) t.collapsed = collapsed;
}

/** Collapse or expand every branch (the central topic always stays expanded). */
export function setAllCollapsed(s: SheetContent, collapsed: boolean): void {
  for (const t of Object.values(s.topics)) {
    if (t.children.length > 0) t.collapsed = collapsed && !isRoot(s, t.id);
  }
}

/** Show topics down to `level` (1 = main topics only); deeper branches collapse. */
export function expandToLevel(s: SheetContent, level: number): void {
  const walk = (id: string, depth: number) => {
    const t = s.topics[id];
    if (!t) return;
    if (t.children.length > 0) t.collapsed = depth >= level;
    t.children.forEach((c) => walk(c, depth + 1));
  };
  walk(s.rootTopicId, 0);
  for (const f of s.floatingTopicIds) walk(f, 1);
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function isFloatingTopic(s: SheetContent, id: string): boolean {
  return s.floatingTopicIds.includes(id);
}

/** Take a branch out of the tree as a floating topic whose box starts at `position`. */
export function detachTopic(s: SheetContent, id: string, position: Point): boolean {
  const t = s.topics[id];
  if (!t?.parentId) return false;
  const parent = getTopic(s, t.parentId);
  parent.children.splice(parent.children.indexOf(id), 1);
  t.parentId = null;
  t.isFloating = true;
  t.position = { x: Math.round(position.x), y: Math.round(position.y) };
  t.offset = null;
  s.floatingTopicIds.push(id);
  fitGroups(s);
  return true;
}

export function setPosition(s: SheetContent, id: string, position: Point): void {
  const t = s.topics[id];
  if (t && isFloatingTopic(s, id))
    t.position = { x: Math.round(position.x), y: Math.round(position.y) };
}

/** Manual nudge on top of the automatic layout; (0, 0) clears it. */
export function setOffset(s: SheetContent, id: string, offset: Point | null): void {
  const t = s.topics[id];
  if (!t || !t.parentId) return;
  const x = Math.round(offset?.x ?? 0);
  const y = Math.round(offset?.y ?? 0);
  t.offset = x === 0 && y === 0 ? null : { x, y };
}

/**
 * Keep boundary and summary ranges inside their parent's children after topics move or are
 * removed; a group whose parent has no children left is dropped (with its summary topic).
 */
export function fitGroups(s: SheetContent): void {
  const fitRange = <T extends { parentId: string; range: [number, number] }>(g: T): boolean => {
    const parent = s.topics[g.parentId];
    if (!parent || parent.children.length === 0) return false;
    const last = parent.children.length - 1;
    g.range = [Math.min(g.range[0], last), Math.min(g.range[1], last)];
    return true;
  };
  s.boundaries = s.boundaries.filter(fitRange);
  s.summaries = s.summaries.filter((g) => {
    if (!fitRange(g)) {
      for (const sub of subtreeIds(s, g.topicId)) delete s.topics[sub];
      return false;
    }
    return true;
  });
}
