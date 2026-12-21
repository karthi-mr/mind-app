/**
 * Layout engine entry point: `layout(sheet, measure) => boxes + connector paths`.
 * Pure and deterministic. One file per structure, all sharing the `StructureFn` interface.
 */
import type { SheetContent, StructureType } from "@/types/sheet";
import type { Block } from "./block";
import { braceMap } from "./brace";
import { LayoutCtx, type StructureRegistry, type StructureSpec } from "./engine";
import { fishbone } from "./fishbone";
import { logic } from "./logic";
import { matrix } from "./matrix";
import { mindmap } from "./mindmap";
import { org } from "./org";
import { pathToString } from "./path";
import { timeline } from "./timeline";
import { tree } from "./tree";
import { treeTable } from "./treeTable";
import {
  DEFAULT_LAYOUT_OPTIONS,
  type LayoutOptions,
  type LayoutResult,
  type MeasureFn,
} from "./types";
import { boundsOf } from "./bounds";
import { boundaryGeoms, placeCallouts, placeSummaries, relationshipGeoms } from "./extras";

export * from "./types";
export { createMeasurer } from "./measure";
export type { StructureSpec } from "./engine";

export const STRUCTURES: StructureRegistry = {
  mindmap,
  logic,
  org,
  tree,
  brace: braceMap,
  timeline,
  fishbone,
  matrix,
  treeTable,
};

/** How a floating topic's own children grow when it has no override of its own. */
function floatingSpec(type: StructureType): StructureSpec {
  switch (type) {
    case "mindmap":
      return { type: "mindmap", variant: "right" };
    case "org":
    case "tree":
    case "brace":
    case "logic":
      return { type, variant: null };
    default:
      return { type: "logic", variant: "right" };
  }
}

/** A floating topic's `position` is its box's left edge and vertical centre. */
function placeFloating(ctx: LayoutCtx, main: Block, below: number): void {
  let fallbackY = below + 80;
  for (const id of ctx.sheet.floatingTopicIds) {
    const topic = ctx.sheet.topics[id];
    if (!topic) continue;
    const sub = ctx.subtree(id, 1, floatingSpec(ctx.sheet.structure.type));
    const r = sub.root;
    const pos = topic.position ?? { x: 0, y: fallbackY + (r.y - sub.bounds.y) + r.height / 2 };
    sub.translate(pos.x - r.x, pos.y - (r.y + r.height / 2));
    main.absorb(sub, "y");
    if (!topic.position) fallbackY += sub.bounds.height + 40;
  }
}

export function layout(
  sheet: SheetContent,
  measure: MeasureFn,
  options: LayoutOptions = DEFAULT_LAYOUT_OPTIONS,
): LayoutResult {
  const ctx = new LayoutCtx(sheet, measure, options, STRUCTURES);
  if (!(sheet.rootTopicId in sheet.topics)) return emptyResult();

  // The central topic always uses the sheet's structure (its own override is ignored).
  const { type, variant } = sheet.structure;
  const main = STRUCTURES[type](ctx, sheet.rootTopicId, 0, variant ?? null);
  const mainBottom = main.bounds.y + main.bounds.height;
  placeFloating(ctx, main, mainBottom);
  placeSummaries(ctx, main);
  placeCallouts(ctx, main);
  const boundaries = boundaryGeoms(ctx, main);
  const relationships = relationshipGeoms(sheet, main.boxes);

  return {
    boxes: main.boxes,
    measures: ctx.measures,
    depths: ctx.depths,
    directions: main.directions,
    siblingAxes: main.axes,
    connectors: main.connectors.map((c) => ({
      id: c.id,
      from: c.from,
      to: c.to,
      depth: c.depth,
      kind: c.kind,
      ...(c.filled ? { filled: true } : {}),
      path: pathToString(c.path),
    })),
    boundaries,
    relationships,
    bounds: boundsOf([
      ...main.boxes.values(),
      ...boundaries.map((b) => b.box),
      ...relationships.flatMap((r) => [r.c1, r.c2].map((p) => ({ ...p, width: 0, height: 0 }))),
    ]),
  };
}

function emptyResult(): LayoutResult {
  return {
    boxes: new Map(),
    measures: new Map(),
    depths: new Map(),
    directions: new Map(),
    siblingAxes: new Map(),
    connectors: [],
    boundaries: [],
    relationships: [],
    bounds: { x: 0, y: 0, width: 0, height: 0 },
  };
}
