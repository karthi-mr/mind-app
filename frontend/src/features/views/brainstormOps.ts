/** Brainstorm board edits, run inside a document-store commit (Immer draft). */
import { newItemId } from "@/store/extrasOps";
import * as ops from "@/store/topicOps";
import type { Brainstorm, SheetContent } from "@/types/sheet";

/** The board, created on first use (older sheets don't have one). */
export function board(s: SheetContent): Brainstorm {
  s.brainstorm ??= { ideas: [], groups: [] };
  return s.brainstorm;
}

export function addIdea(
  s: SheetContent,
  text: string,
  groupId: string | null = null,
  id = newItemId("idea"),
): string | null {
  const clean = text.trim();
  if (!clean) return null;
  const b = board(s);
  b.ideas.push({
    id,
    text: clean.slice(0, 2000),
    groupId: groupId && b.groups.some((g) => g.id === groupId) ? groupId : null,
  });
  return id;
}

export function editIdea(s: SheetContent, id: string, text: string): void {
  const idea = board(s).ideas.find((i) => i.id === id);
  if (idea) idea.text = text.slice(0, 2000);
}

export function removeIdea(s: SheetContent, id: string): void {
  const b = board(s);
  b.ideas = b.ideas.filter((i) => i.id !== id);
}

/** Move an idea into a group (null = ungrouped), before `beforeId` or at the end. */
export function moveIdea(
  s: SheetContent,
  id: string,
  groupId: string | null,
  beforeId?: string | null,
): void {
  const b = board(s);
  const idx = b.ideas.findIndex((i) => i.id === id);
  if (idx < 0) return;
  if (groupId && !b.groups.some((g) => g.id === groupId)) return;
  const [idea] = b.ideas.splice(idx, 1);
  if (!idea) return;
  idea.groupId = groupId;
  const at = beforeId ? b.ideas.findIndex((i) => i.id === beforeId) : -1;
  if (at >= 0) b.ideas.splice(at, 0, idea);
  else b.ideas.push(idea);
}

export function addGroup(s: SheetContent, title = "New group", id = newItemId("group")): string {
  board(s).groups.push({ id, title });
  return id;
}

export function renameGroup(s: SheetContent, id: string, title: string): void {
  const g = board(s).groups.find((x) => x.id === id);
  if (g) g.title = title.slice(0, 500);
}

/** Remove a group; its ideas go back to the ungrouped column. */
export function removeGroup(s: SheetContent, id: string): void {
  const b = board(s);
  b.groups = b.groups.filter((g) => g.id !== id);
  for (const i of b.ideas) if (i.groupId === id) i.groupId = null;
}

/**
 * Turn groups into main branches (group title → main topic, ideas → its subtopics) and
 * remove them from the board. Returns the new main topic ids.
 */
export function groupsToBranches(
  s: SheetContent,
  groupIds: string[],
  makeId: () => string = ops.newTopicId,
): string[] {
  const b = board(s);
  const created: string[] = [];
  for (const gid of groupIds) {
    const group = b.groups.find((g) => g.id === gid);
    if (!group) continue;
    const ideas = b.ideas.filter((i) => i.groupId === gid);
    const main = makeId();
    ops.addChild(s, s.rootTopicId, main, group.title.trim() || "Main Topic");
    for (const idea of ideas) ops.addChild(s, main, makeId(), idea.text);
    created.push(main);
    b.ideas = b.ideas.filter((i) => i.groupId !== gid);
    b.groups = b.groups.filter((g) => g.id !== gid);
  }
  return created;
}

/** Ungrouped ideas become main topics of their own. */
export function ungroupedToTopics(
  s: SheetContent,
  makeId: () => string = ops.newTopicId,
): string[] {
  const b = board(s);
  const created: string[] = [];
  for (const idea of b.ideas.filter((i) => i.groupId === null)) {
    const id = makeId();
    ops.addChild(s, s.rootTopicId, id, idea.text);
    created.push(id);
  }
  b.ideas = b.ideas.filter((i) => i.groupId !== null);
  return created;
}
