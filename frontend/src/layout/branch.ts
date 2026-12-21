/**
 * A subtree that grows sideways (right or left): the topic is centred on the stack of its
 * child blocks. Shared by mind map branches, logic charts and brace maps.
 */
import { Block } from "./block";
import { stackedSize, type LayoutCtx, type StructureSpec } from "./engine";
import { brace, hCurve, hElbow, line, taperedCurve, type Path } from "./path";
import type { Box } from "./types";
import type { LineStyle } from "@/types/sheet";

export type Side = "right" | "left";
export type SideConnector = LineStyle | "brace";

/** Width of a tapered branch where it leaves its parent. */
export const taperWidth = (depth: number) => Math.max(2.5, 9 - depth * 2.5);

/** Line between two points that leaves and arrives horizontally, in the given style. */
export function styledPath(
  style: LineStyle,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  depth: number,
  elbowX = (x1 + x2) / 2,
): Path {
  switch (style) {
    case "straight":
      return line(x1, y1, x2, y2);
    case "elbow":
      return hElbow(x1, y1, x2, y2, elbowX);
    case "tapered":
      return taperedCurve(x1, y1, x2, y2, taperWidth(depth));
    default:
      return hCurve(x1, y1, x2, y2);
  }
}

/** Connector from a parent's side to a child's facing side. */
export function sidePath(
  parent: Box,
  child: Box,
  side: Side,
  style: LineStyle,
  gap: number,
  depth = 1,
): Path {
  const py = parent.y + parent.height / 2;
  const cy = child.y + child.height / 2;
  const x1 = side === "right" ? parent.x + parent.width : parent.x;
  const x2 = side === "right" ? child.x : child.x + child.width;
  return styledPath(style, x1, py, x2, cy, depth, x1 + (side === "right" ? gap / 2 : -gap / 2));
}

export function sideTree(
  ctx: LayoutCtx,
  id: string,
  depth: number,
  side: Side,
  style: SideConnector,
  inherited: StructureSpec,
): Block {
  const { siblingGap, levelGap } = ctx.options;
  const gap = style === "brace" ? levelGap * 1.2 : levelGap;
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const kids = ctx.childBlocks(id, depth, inherited);
  const lineStyle = style === "brace" ? "curved" : ctx.lineStyle(id, style);
  const total = stackedSize(
    kids.map((k) => k.bounds.height),
    siblingGap,
  );
  const root = block.add(
    id,
    { x: 0, y: Math.max(0, (total - m.height) / 2), width: m.width, height: m.height },
    side,
    "y",
  );
  if (kids.length === 0) return block;

  let top = Math.max(0, (m.height - total) / 2);
  const column = side === "right" ? m.width + gap : -gap;
  for (const kid of kids) {
    const b = kid.bounds;
    const dx = side === "right" ? column - b.x : column - (b.x + b.width);
    ctx.place(block, kid, dx, top - b.y, "y");
    top += b.height + siblingGap;
    if (style !== "brace")
      block.connect(
        id,
        kid.rootId,
        sidePath(root, kid.root, side, lineStyle, gap, depth),
        depth + 1,
        "branch",
        kid.rootId,
        lineStyle === "tapered",
      );
  }
  if (style === "brace") addBrace(block, root, kids, side, gap, depth);
  return block;
}

function addBrace(
  block: Block,
  root: Box,
  kids: Block[],
  side: Side,
  gap: number,
  depth: number,
): void {
  const first = kids[0]?.root;
  const last = kids[kids.length - 1]?.root;
  if (!first || !last) return;
  const y1 = first.y + first.height / 2;
  const y2 = last.y + last.height / 2;
  const ym = root.y + root.height / 2;
  const edge = side === "right" ? root.x + root.width : root.x;
  const x = side === "right" ? edge + gap * 0.55 : edge - gap * 0.55;
  const tip = side === "right" ? edge + 4 : edge - 4;
  const path =
    kids.length === 1
      ? hElbow(tip, ym, side === "right" ? first.x : first.x + first.width, y1)
      : brace(x, y1, y2, ym, tip);
  block.connect(
    block.rootId,
    kids[0]?.rootId ?? block.rootId,
    path,
    depth + 1,
    "branch",
    `brace:${block.rootId}`,
  );
}
