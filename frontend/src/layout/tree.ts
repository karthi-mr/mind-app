/**
 * Tree chart: children are listed under their parent, indented, joined by a vertical trunk
 * (like a file tree). Variants: right (indent to the right), left (indent to the left).
 * The internal variants right-up / left-up list children above the parent (timelines use it).
 */
import { Block } from "./block";
import { stackedSize, type StructureFn } from "./engine";
import { polyline } from "./path";

const TRUNK = 14;

export const tree: StructureFn = (ctx, id, depth, variant) => {
  const left = variant?.startsWith("left") ?? false;
  const up = variant?.endsWith("-up") ?? false;
  // Grandchildren list downward again only below the parent; above it they keep growing up.
  const spec = { type: "tree" as const, variant: variant ?? "right" };
  const { siblingGap, levelGap } = ctx.options;
  const indent = Math.max(TRUNK + 12, levelGap * 0.8);
  const vGap = Math.max(8, siblingGap * 0.7);
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const kids = ctx.childBlocks(id, depth, spec);
  const root = block.add(
    id,
    { x: 0, y: 0, width: m.width, height: m.height },
    up ? "up" : "down",
    "y",
  );
  if (kids.length === 0) return block;

  const trunkX = left ? root.width - TRUNK : TRUNK;
  const startY = up ? root.y : root.y + root.height;
  const total = stackedSize(
    kids.map((k) => k.bounds.height),
    vGap,
  );
  // Below: first child nearest the parent, going down. Above: first child nearest too, going up.
  let cursor = up ? startY - vGap - total : startY + vGap;
  const ordered = up ? [...kids].reverse() : kids;
  for (const kid of ordered) {
    const b = kid.bounds;
    const dx = left ? root.width - indent - (b.x + b.width) : indent - b.x;
    ctx.place(block, kid, dx, cursor - b.y, "y");
    cursor += b.height + vGap;
    const c = kid.root;
    const cy = c.y + c.height / 2;
    const cx = left ? c.x + c.width : c.x;
    block.connect(
      id,
      kid.rootId,
      polyline([
        [trunkX, startY],
        [trunkX, cy],
        [cx, cy],
      ]),
      depth + 1,
    );
  }
  return block;
};
