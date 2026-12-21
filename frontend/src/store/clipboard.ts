/** Copy/paste of subtrees, plus plain-text outlines (one topic per line, indent = depth). */
import type { SheetContent, Topic } from "@/types/sheet";
import { createTopic, getTopic, newTopicId, subtreeIds, topLevelOnly } from "./topicOps";

type TopicProps = Omit<Topic, "id" | "parentId" | "children">;

export interface ClipNode {
  props: TopicProps;
  children: ClipNode[];
}

function propsOf(t: Topic): TopicProps {
  const { id: _id, parentId: _p, children: _c, ...props } = t;
  return structuredClone(props);
}

export function extractSubtree(s: SheetContent, id: string): ClipNode {
  const t = getTopic(s, id);
  return { props: propsOf(t), children: t.children.map((c) => extractSubtree(s, c)) };
}

export function extractSelection(s: SheetContent, ids: string[]): ClipNode[] {
  return topLevelOnly(s, ids).map((id) => extractSubtree(s, id));
}

/** Insert a copied subtree under `parentId`; returns the new top topic id. */
export function insertClip(
  s: SheetContent,
  parentId: string,
  clip: ClipNode,
  index?: number,
  makeId: () => string = newTopicId,
): string {
  const parent = getTopic(s, parentId);
  const build = (node: ClipNode, pid: string): string => {
    const id = makeId();
    const topic: Topic = {
      ...createTopic(id, node.props.title, pid),
      ...structuredClone(node.props),
    };
    topic.isFloating = false;
    topic.position = null;
    s.topics[id] = topic;
    topic.children = node.children.map((c) => build(c, id));
    return id;
  };
  const id = build(clip, parentId);
  const at = index === undefined ? parent.children.length : index;
  parent.children.splice(at, 0, id);
  parent.collapsed = false;
  return id;
}

/** Duplicate each selected subtree right after the original. Returns the copies' ids. */
export function duplicateTopics(s: SheetContent, ids: string[]): string[] {
  const copies: string[] = [];
  const attached = ids.filter((id) => s.topics[id]?.parentId);
  for (const id of topLevelOnly(s, attached)) {
    const t = getTopic(s, id);
    if (!t.parentId) continue;
    const parent = getTopic(s, t.parentId);
    copies.push(insertClip(s, parent.id, extractSubtree(s, id), parent.children.indexOf(id) + 1));
  }
  return copies;
}

export function clipFromTitle(title: string, children: ClipNode[] = []): ClipNode {
  const { id: _i, parentId: _p, children: _c, ...props } = createTopic("x", title, null);
  return { props, children };
}

const BULLET = /^(?:[-*+•]|\d+[.)]|#{1,6})\s+/;

/**
 * Parse indented text into a forest. Tabs count as one level; spaces are grouped by the
 * smallest indent seen. Bullets ("-", "*", "1.") and Markdown heading marks are stripped.
 */
export function parseTextOutline(text: string): ClipNode[] {
  const rows = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .map((line) => {
      const indent = /^[ \t]*/.exec(line)?.[0] ?? "";
      const width = [...indent].reduce((w, ch) => w + (ch === "\t" ? 4 : 1), 0);
      const heading = /^#{1,6}(?=\s)/.exec(line.trim())?.[0].length;
      return { width, heading, title: line.trim().replace(BULLET, "").trim() };
    });
  if (rows.length === 0) return [];

  const unit = Math.min(...rows.filter((r) => r.width > 0).map((r) => r.width), 4) || 4;
  const roots: ClipNode[] = [];
  const stack: { level: number; node: ClipNode }[] = [];
  for (const row of rows) {
    const level = row.heading !== undefined ? row.heading - 1 : Math.round(row.width / unit) + 10;
    const node = clipFromTitle(row.title);
    while (stack.length && (stack[stack.length - 1] as { level: number }).level >= level)
      stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.node.children.push(node);
    else roots.push(node);
    stack.push({ level, node });
  }
  return roots;
}

/** Tab-indented titles of the selection (for the system clipboard). */
export function toTextOutline(s: SheetContent, ids: string[]): string {
  const lines: string[] = [];
  for (const top of topLevelOnly(s, ids)) {
    const base = depth(s, top);
    for (const id of subtreeIds(s, top)) {
      lines.push("\t".repeat(depth(s, id) - base) + getTopic(s, id).title.replace(/\n/g, " "));
    }
  }
  return lines.join("\n");
}

function depth(s: SheetContent, id: string): number {
  let d = 0;
  let p = s.topics[id]?.parentId ?? null;
  while (p) {
    d++;
    p = s.topics[p]?.parentId ?? null;
  }
  return d;
}
