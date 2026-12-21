/**
 * Things laid out after the tree: summaries (a brace + summary topic beside a sibling range),
 * callouts (a bubble topic above its host), boundaries (a frame around a sibling range) and
 * relationship curves. They are drawn over the tree's layout without moving it.
 */
import type { SheetContent } from "@/types/sheet";
import type { Block } from "./block";
import type { LayoutCtx } from "./engine";
import { brace, line, pathToString, polyline, type Path } from "./path";
import type { Box, BoundaryGeom, RelationshipGeom } from "./types";

const SUMMARY_GAP = 44;
const BOUNDARY_PAD = 10;
const BOUNDARY_TITLE = 24;
const CALLOUT_GAP = 22;

/** Union of the visible boxes of the given topics and everything under them. */
function rangeBox(ctx: LayoutCtx, main: Block, ids: string[]): Box | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const walk = (id: string) => {
    const b = main.boxes.get(id);
    if (!b) return;
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
    for (const c of ctx.children(id)) walk(c);
  };
  ids.forEach(walk);
  return minX === Infinity ? null : { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** The visible children of `parentId` in [a, b]. */
function rangeIds(
  ctx: LayoutCtx,
  main: Block,
  parentId: string,
  [a, b]: [number, number],
): string[] {
  const parent = ctx.sheet.topics[parentId];
  if (!parent || parent.collapsed || !main.boxes.has(parentId)) return [];
  return parent.children.slice(a, b + 1).filter((id) => main.boxes.has(id));
}

/** Swap x and y in a path (to turn a vertical brace into a horizontal one). */
const swapXY = (p: Path): Path =>
  p.map((s) => ({ c: s.c, p: s.p.map((_, i) => s.p[i % 2 === 0 ? i + 1 : i - 1] as number) }));

export function placeSummaries(ctx: LayoutCtx, main: Block): void {
  for (const sum of ctx.sheet.summaries) {
    const ids = rangeIds(ctx, main, sum.parentId, sum.range);
    const first = ids[0];
    if (!first || !(sum.topicId in ctx.sheet.topics)) continue;
    const u = rangeBox(ctx, main, ids) as Box;
    const depth = ctx.depths.get(first) ?? 1;
    const rowWise = main.axes.get(first) === "x";
    const dir = main.directions.get(first);
    if (!rowWise) {
      const side = dir === "left" ? "left" : "right";
      const block = ctx.subtree(sum.topicId, depth, { type: "logic", variant: side });
      const r = block.root;
      const edge = side === "right" ? u.x + u.width : u.x;
      const x = side === "right" ? edge + SUMMARY_GAP : edge - SUMMARY_GAP - r.width;
      block.translate(x - r.x, u.y + u.height / 2 - (r.y + r.height / 2));
      main.absorb(block, "y");
      const s = side === "right" ? 1 : -1;
      const tip = edge + s * 24;
      const path = [
        ...brace(edge + s * 12, u.y, u.y + u.height, u.y + u.height / 2, tip),
        ...line(
          tip,
          u.y + u.height / 2,
          side === "right" ? block.root.x : block.root.x + block.root.width,
          u.y + u.height / 2,
        ),
      ];
      main.connect(first, sum.topicId, path, depth, "summary", `summary:${sum.id}`);
    } else {
      const up = dir === "up";
      const block = ctx.subtree(sum.topicId, depth, { type: "org", variant: up ? "up" : "down" });
      const r = block.root;
      const edge = up ? u.y : u.y + u.height;
      const y = up ? edge - SUMMARY_GAP - r.height : edge + SUMMARY_GAP;
      block.translate(u.x + u.width / 2 - (r.x + r.width / 2), y - r.y);
      main.absorb(block, "x");
      const s = up ? -1 : 1;
      const tip = edge + s * 24;
      const cx = u.x + u.width / 2;
      const path = [
        ...swapXY(brace(edge + s * 12, u.x, u.x + u.width, cx, tip)),
        ...line(cx, tip, cx, up ? block.root.y + block.root.height : block.root.y),
      ];
      main.connect(first, sum.topicId, path, depth, "summary", `summary:${sum.id}`);
    }
  }
}

export function placeCallouts(ctx: LayoutCtx, main: Block): void {
  for (const c of ctx.sheet.callouts) {
    const host = main.boxes.get(c.topicId);
    if (!host || !(c.calloutTopicId in ctx.sheet.topics)) continue;
    const block = ctx.subtree(c.calloutTopicId, 2, { type: "logic", variant: "right" });
    const r = block.root;
    const off = ctx.sheet.topics[c.calloutTopicId]?.offset;
    block.translate(
      host.x + host.width / 2 - (r.x + r.width / 2) + 12 + (off?.x ?? 0),
      host.y - CALLOUT_GAP - (r.y + r.height) + (off?.y ?? 0),
    );
    main.absorb(block, "y");
    const b = block.root;
    const bx = Math.min(Math.max(host.x + host.width / 2, b.x + 14), b.x + b.width - 14);
    const tail = polyline([
      [bx - 7, b.y + b.height - 1],
      [host.x + host.width / 2, host.y - 2],
      [bx + 7, b.y + b.height - 1],
    ]);
    main.connect(c.topicId, c.calloutTopicId, tail, 2, "callout", `callout:${c.id}`, true);
  }
}

export function boundaryGeoms(ctx: LayoutCtx, main: Block): BoundaryGeom[] {
  const out: BoundaryGeom[] = [];
  for (const b of ctx.sheet.boundaries) {
    const ids = rangeIds(ctx, main, b.parentId, b.range);
    const u = ids.length ? rangeBox(ctx, main, ids) : null;
    if (!u) continue;
    const top = b.title ? BOUNDARY_TITLE : 0;
    out.push({
      id: b.id,
      box: {
        x: u.x - BOUNDARY_PAD,
        y: u.y - BOUNDARY_PAD - top,
        width: u.width + BOUNDARY_PAD * 2,
        height: u.height + BOUNDARY_PAD * 2 + top,
      },
      titleHeight: top,
    });
  }
  return out;
}

/** Where the ray from the box centre towards `p` leaves the box. */
function exitPoint(box: Box, p: { x: number; y: number }): { x: number; y: number } {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: box.y };
  const tx = dx === 0 ? Infinity : box.width / 2 / Math.abs(dx);
  const ty = dy === 0 ? Infinity : box.height / 2 / Math.abs(dy);
  const t = Math.min(tx, ty, 1);
  return { x: cx + dx * t, y: cy + dy * t };
}

/** Control points are stored relative to the centre of the topic they belong to. */
export function relationshipGeoms(
  sheet: SheetContent,
  boxes: Map<string, Box>,
): RelationshipGeom[] {
  const out: RelationshipGeom[] = [];
  for (const r of sheet.relationships) {
    const a = boxes.get(r.from);
    const b = boxes.get(r.to);
    if (!a || !b) continue;
    const ac = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const bc = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    let c1: { x: number; y: number };
    let c2: { x: number; y: number };
    const [p1, p2] = r.controlPoints;
    if (p1 && p2) {
      c1 = { x: ac.x + p1.x, y: ac.y + p1.y };
      c2 = { x: bc.x + p2.x, y: bc.y + p2.y };
    } else {
      // Default: a gentle bow to one side of the straight line.
      const dx = bc.x - ac.x;
      const dy = bc.y - ac.y;
      const len = Math.hypot(dx, dy) || 1;
      const bow = Math.min(120, len * 0.3);
      const nx = (-dy / len) * bow;
      const ny = (dx / len) * bow;
      c1 = { x: ac.x + dx * 0.25 + nx, y: ac.y + dy * 0.25 + ny };
      c2 = { x: bc.x - dx * 0.25 + nx, y: bc.y - dy * 0.25 + ny };
    }
    const start = exitPoint(a, c1);
    const end = exitPoint(b, c2);
    const at = (t: number, k: "x" | "y") =>
      (1 - t) ** 3 * start[k] +
      3 * (1 - t) ** 2 * t * c1[k] +
      3 * (1 - t) * t ** 2 * c2[k] +
      t ** 3 * end[k];
    out.push({
      id: r.id,
      start,
      end,
      c1,
      c2,
      anchors: [ac, bc],
      mid: { x: at(0.5, "x"), y: at(0.5, "y") },
      path: pathToString([
        { c: "M", p: [start.x, start.y] },
        { c: "C", p: [c1.x, c1.y, c2.x, c2.y, end.x, end.y] },
      ]),
    });
  }
  return out;
}
