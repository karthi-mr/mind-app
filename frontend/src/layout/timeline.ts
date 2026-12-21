/**
 * Timeline: main topics sit along an axis in order.
 * - horizontal: the axis runs right from the central topic; branches alternate below/above.
 * - vertical:   the axis runs down from the central topic; branches alternate right/left.
 */
import { Block } from "./block";
import { clearShift, type LayoutCtx, type StructureFn } from "./engine";
import { line } from "./path";

export const timeline: StructureFn = (ctx, id, depth, variant) =>
  variant === "vertical" ? vertical(ctx, id, depth) : horizontal(ctx, id, depth);

function horizontal(ctx: LayoutCtx, id: string, depth: number): Block {
  const gap = ctx.options.siblingGap * 1.8;
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const root = block.add(
    id,
    { x: 0, y: -m.height / 2, width: m.width, height: m.height },
    "right",
    "x",
  );
  const mains = ctx.children(id);
  if (mains.length === 0) return block;

  let cursor = root.width + ctx.options.rootGap;
  let last = root;
  let lastId = id;
  mains.forEach((main, i) => {
    const side = i % 2 === 0 ? "below" : "above";
    const kid = ctx.subtree(main, depth + 1, {
      type: "tree",
      variant: side === "below" ? "right" : "right-up",
    });
    const r = kid.root;
    const dy = -(r.y + r.height / 2);
    // After the previous main topic, and clear of every branch already placed.
    const dx = clearShift(block.boxes.values(), kid.boxes.values(), "x", cursor - r.x, dy, gap / 2);
    ctx.place(block, kid, dx, dy, "x");
    cursor = kid.root.x + kid.root.width + gap;
    last = kid.root;
    lastId = main;
  });
  block.connect(
    id,
    lastId,
    line(root.x + root.width, 0, last.x + last.width + 24, 0),
    depth + 1,
    "spine",
    `spine:${id}`,
  );
  return block;
}

function vertical(ctx: LayoutCtx, id: string, depth: number): Block {
  const gap = ctx.options.siblingGap * 1.4;
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const root = block.add(
    id,
    { x: -m.width / 2, y: 0, width: m.width, height: m.height },
    "down",
    "y",
  );
  const mains = ctx.children(id);
  if (mains.length === 0) return block;

  let cursor = root.height + ctx.options.levelGap;
  let last = root;
  let lastId = id;
  mains.forEach((main, i) => {
    const side = i % 2 === 0 ? "right" : "left";
    const kid = ctx.subtree(main, depth + 1, { type: "logic", variant: side });
    const r = kid.root;
    const dx = -(r.x + r.width / 2);
    const dy = clearShift(block.boxes.values(), kid.boxes.values(), "y", cursor - r.y, dx, gap / 2);
    ctx.place(block, kid, dx, dy, "y");
    cursor = kid.root.y + kid.root.height + gap;
    last = kid.root;
    lastId = main;
  });
  block.connect(
    id,
    lastId,
    line(0, root.height, 0, last.y + last.height + 24),
    depth + 1,
    "spine",
    `spine:${id}`,
  );
  return block;
}
