/**
 * Org chart: children sit side by side below (down) or above (up) their parent, which is
 * centred over them; square elbow connectors. Variants: down, up.
 */
import { Block } from "./block";
import { stackedSize, type StructureFn } from "./engine";
import { vElbow } from "./path";

export const org: StructureFn = (ctx, id, depth, variant) => {
  const up = variant === "up";
  const spec = { type: "org" as const, variant: up ? "up" : "down" };
  const { siblingGap, levelGap } = ctx.options;
  const hGap = siblingGap * 1.5;
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const kids = ctx.childBlocks(id, depth, spec);
  const total = stackedSize(
    kids.map((k) => k.bounds.width),
    hGap,
  );
  const root = block.add(
    id,
    { x: Math.max(0, (total - m.width) / 2), y: 0, width: m.width, height: m.height },
    up ? "up" : "down",
    "x",
  );
  if (kids.length === 0) return block;

  let left = Math.max(0, (m.width - total) / 2);
  const rowEdge = up ? -levelGap : m.height + levelGap;
  const px = root.x + root.width / 2;
  const py = up ? root.y : root.y + root.height;
  const midY = up ? py - levelGap / 2 : py + levelGap / 2;
  for (const kid of kids) {
    const b = kid.bounds;
    const dy = up ? rowEdge - (b.y + b.height) : rowEdge - b.y;
    ctx.place(block, kid, left - b.x, dy, "x");
    left += b.width + hGap;
    const c = kid.root;
    const cy = up ? c.y + c.height : c.y;
    block.connect(id, kid.rootId, vElbow(px, py, c.x + c.width / 2, cy, midY), depth + 1);
  }
  return block;
};
