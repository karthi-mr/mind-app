/**
 * Relationships, boundaries, summaries and callouts. Pure functions on SheetContent (an Immer
 * draft in the app), like topicOps.
 */
import type {
  Boundary,
  BoundaryStyle,
  Relationship,
  RelationshipStyle,
  SheetContent,
  Point,
} from "@/types/sheet";
import { createTopic, newTopicId, topLevelOnly } from "./topicOps";

export function newItemId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

/** Selected topics as one sibling range: [parentId, first, last], or null if they aren't. */
export function siblingRange(s: SheetContent, ids: string[]): [string, number, number] | null {
  const tops = topLevelOnly(s, ids);
  if (tops.length === 0) return null;
  const parentId = s.topics[tops[0] as string]?.parentId;
  if (!parentId) return null;
  const parent = s.topics[parentId];
  if (!parent) return null;
  const idx = tops.map((id) =>
    s.topics[id]?.parentId === parentId ? parent.children.indexOf(id) : -1,
  );
  if (idx.some((i) => i < 0)) return null;
  return [parentId, Math.min(...idx), Math.max(...idx)];
}

// ---- relationships ----------------------------------------------------------------------

export function addRelationship(
  s: SheetContent,
  from: string,
  to: string,
  id = newItemId("r"),
): string | null {
  if (from === to || !(from in s.topics) || !(to in s.topics)) return null;
  s.relationships.push({ id, from, to, label: "", controlPoints: [], style: {} });
  return id;
}

export function getRelationship(s: SheetContent, id: string): Relationship | undefined {
  return s.relationships.find((r) => r.id === id);
}

export function updateRelationship(
  s: SheetContent,
  id: string,
  patch: { label?: string; controlPoints?: Point[]; style?: Partial<RelationshipStyle> },
): void {
  const r = getRelationship(s, id);
  if (!r) return;
  if (patch.label !== undefined) r.label = patch.label.slice(0, 500);
  if (patch.controlPoints)
    r.controlPoints = patch.controlPoints.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  if (patch.style) {
    for (const [k, v] of Object.entries(patch.style) as [keyof RelationshipStyle, never][]) {
      if (v === undefined) delete r.style[k];
      else r.style[k] = v;
    }
  }
}

// ---- boundaries --------------------------------------------------------------------------

export function addBoundary(s: SheetContent, ids: string[], id = newItemId("b")): string | null {
  const range = siblingRange(s, ids);
  if (!range) return null;
  const [parentId, a, b] = range;
  s.boundaries.push({ id, parentId, range: [a, b], title: "", style: {} });
  return id;
}

export function getBoundary(s: SheetContent, id: string): Boundary | undefined {
  return s.boundaries.find((b) => b.id === id);
}

export function updateBoundary(
  s: SheetContent,
  id: string,
  patch: { title?: string; style?: Partial<BoundaryStyle> },
): void {
  const b = getBoundary(s, id);
  if (!b) return;
  if (patch.title !== undefined) b.title = patch.title.slice(0, 200);
  if (patch.style) {
    for (const [k, v] of Object.entries(patch.style) as [keyof BoundaryStyle, never][]) {
      if (v === undefined) delete b.style[k];
      else b.style[k] = v;
    }
  }
}

// ---- summaries and callouts --------------------------------------------------------------

/** A summary topic covering the selected siblings. Returns the new summary topic's id. */
export function addSummary(
  s: SheetContent,
  ids: string[],
  topicId = newTopicId(),
  id = newItemId("s"),
): string | null {
  const range = siblingRange(s, ids);
  if (!range) return null;
  const [parentId, a, b] = range;
  s.topics[topicId] = createTopic(topicId, "Summary", null);
  s.summaries.push({ id, parentId, range: [a, b], topicId });
  return topicId;
}

/** A callout bubble attached to a topic. Returns the callout topic's id. */
export function addCallout(
  s: SheetContent,
  hostId: string,
  topicId = newTopicId(),
  id = newItemId("c"),
): string | null {
  if (!(hostId in s.topics) || isDetachedExtra(s, hostId)) return null;
  s.topics[topicId] = createTopic(topicId, "Callout", null);
  s.callouts.push({ id, topicId: hostId, calloutTopicId: topicId });
  return topicId;
}

/** Summary and callout topics live outside the tree (no parent, not floating). */
export function isDetachedExtra(s: SheetContent, id: string): boolean {
  return (
    s.summaries.some((x) => x.topicId === id) || s.callouts.some((c) => c.calloutTopicId === id)
  );
}

export function removeItem(s: SheetContent, kind: "relationship" | "boundary", id: string): void {
  if (kind === "relationship") s.relationships = s.relationships.filter((r) => r.id !== id);
  else s.boundaries = s.boundaries.filter((b) => b.id !== id);
}
