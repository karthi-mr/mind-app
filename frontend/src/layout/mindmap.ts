/**
 * Mind map: the central topic in the middle, main topics split between right and left.
 *
 * Variants:
 * - balanced:      right side top→bottom, left side top→bottom (split by subtree height)
 * - clockwise:     right side top→bottom, then the left side bottom→top
 * - anticlockwise: left side top→bottom, then the right side bottom→top
 * - right / left:  a single branch growing one way (used for main topics and their children)
 */
import { Block } from "./block";
import { sideTree, styledPath, type Side } from "./branch";
import { stackedSize, type LayoutCtx, type StructureFn } from "./engine";
import type { Box } from "./types";
import type { LineStyle } from "@/types/sheet";

export type MindmapVariant = "balanced" | "clockwise" | "anticlockwise";

/** Index where the first group ends: fill until it holds about half the total height. */
function splitIndex(extents: number[]): number {
  const total = extents.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let i = 0; i < extents.length; i++) {
    acc += extents[i] as number;
    if (acc >= total / 2) {
      // Pick whichever boundary (before or after i) is closer to half.
      const withI = Math.abs(acc - total / 2);
      const withoutI = Math.abs(acc - (extents[i] as number) - total / 2);
      return withoutI < withI && i > 0 ? i : i + 1;
    }
  }
  return extents.length;
}

export function splitSides(
  ids: string[],
  extents: number[],
  variant: MindmapVariant,
): { right: string[]; left: string[] } {
  const k = splitIndex(extents);
  const first = ids.slice(0, k);
  const rest = ids.slice(k);
  switch (variant) {
    case "clockwise":
      return { right: first, left: [...rest].reverse() };
    case "anticlockwise":
      return { left: first, right: [...rest].reverse() };
    default:
      return { right: first, left: rest };
  }
}

/** Main branches leave the central topic from just inside its edge, so they fan out. */
function rootPath(root: Box, child: Box, side: Side, style: LineStyle) {
  const cy = root.y + root.height / 2;
  const inset = style === "curved" || style === "tapered" ? Math.min(root.width / 4, 24) : 0;
  const childY = child.y + child.height / 2;
  return side === "right"
    ? styledPath(style, root.x + root.width - inset, cy, child.x, childY, 0)
    : styledPath(style, root.x + inset, cy, child.x + child.width, childY, 0);
}

const branchSpec = (side: Side) => ({ type: "mindmap" as const, variant: side });

export const mindmap: StructureFn = (ctx, id, depth, variant) => {
  if (variant === "right" || variant === "left") {
    return sideTree(
      ctx,
      id,
      depth,
      variant,
      ctx.options.defaultLineStyle ?? "curved",
      branchSpec(variant),
    );
  }
  return mindmapCentre(ctx, id, depth, (variant as MindmapVariant | null) ?? "balanced");
};

function mindmapCentre(ctx: LayoutCtx, id: string, depth: number, variant: MindmapVariant): Block {
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const root = block.add(
    id,
    { x: -m.width / 2, y: -m.height / 2, width: m.width, height: m.height },
    "right",
    "y",
  );

  const mains = ctx.children(id);
  // Right and left branches have the same height, so lay out right first to split sides.
  const rightBlocks = new Map(
    mains.map((c) => [c, ctx.subtree(c, depth + 1, branchSpec("right"))]),
  );
  const extents = mains.map((c) => rightBlocks.get(c)?.bounds.height ?? 0);
  const sides = splitSides(mains, extents, variant);
  const gap = ctx.options.siblingGap * 1.6;
  const rootStyle = ctx.lineStyle(id, ctx.options.defaultLineStyle ?? "curved");

  const placeSide = (ids: string[], side: Side) => {
    const kids = ids.map((c) =>
      side === "right"
        ? (rightBlocks.get(c) as Block)
        : ctx.subtree(c, depth + 1, branchSpec("left")),
    );
    const total = stackedSize(
      kids.map((k) => k.bounds.height),
      gap,
    );
    let top = -total / 2;
    const edge =
      side === "right" ? root.x + root.width + ctx.options.rootGap : root.x - ctx.options.rootGap;
    for (const kid of kids) {
      const b = kid.bounds;
      const dx = side === "right" ? edge - b.x : edge - (b.x + b.width);
      ctx.place(block, kid, dx, top - b.y, "y");
      block.connect(
        id,
        kid.rootId,
        rootPath(root, kid.root, side, rootStyle),
        depth + 1,
        "branch",
        kid.rootId,
        rootStyle === "tapered",
      );
      top += b.height + gap;
    }
  };
  placeSide(sides.right, "right");
  placeSide(sides.left, "left");
  if (sides.left.length && !sides.right.length) block.directions.set(id, "left");
  return block;
}
