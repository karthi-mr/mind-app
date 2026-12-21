/** Outline editing on the shared sheet: rows are the visible topics in tree order. */
import * as ops from "@/store/topicOps";
import type { SheetContent } from "@/types/sheet";

export interface OutlineRow {
  id: string;
  depth: number;
  /** Tree the row belongs to: the central topic's or a floating topic's. */
  tree: string;
}

/** Visible rows: the main tree, then each floating topic's tree. Collapsed children are hidden. */
export function outlineRows(sheet: SheetContent): OutlineRow[] {
  const rows: OutlineRow[] = [];
  const walk = (id: string, depth: number, tree: string) => {
    const t = sheet.topics[id];
    if (!t) return;
    rows.push({ id, depth, tree });
    if (!t.collapsed) t.children.forEach((c) => walk(c, depth + 1, tree));
  };
  walk(sheet.rootTopicId, 0, sheet.rootTopicId);
  sheet.floatingTopicIds.forEach((f) => walk(f, 0, f));
  return rows;
}

/** Make a topic the last child of its previous sibling. */
export function indent(s: SheetContent, id: string): boolean {
  const t = s.topics[id];
  if (!t?.parentId) return false;
  const siblings = s.topics[t.parentId]?.children ?? [];
  const prev = siblings[siblings.indexOf(id) - 1];
  if (!prev) return false;
  return ops.moveTopic(s, id, prev);
}

/** Move a topic one place up or down among its siblings. */
export function shift(s: SheetContent, id: string, step: -1 | 1): boolean {
  const t = s.topics[id];
  if (!t?.parentId) return false;
  const siblings = s.topics[t.parentId]?.children ?? [];
  const i = siblings.indexOf(id);
  const j = i + step;
  if (j < 0 || j >= siblings.length) return false;
  siblings.splice(i, 1);
  siblings.splice(j, 0, id);
  ops.fitGroups(s);
  return true;
}
