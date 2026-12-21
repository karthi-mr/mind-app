/**
 * Fishbone (cause and effect): the central topic is the head; a spine runs away from it and
 * main topics hang off slanted bones, alternating above and below. Their subtopics attach to
 * the bone and grow towards the tail. Variants: right (head on the right), left.
 */
import { Block } from "./block";
import { stackedSize, type LayoutCtx, type StructureFn } from "./engine";
import { line } from "./path";

/** Horizontal run of a bone per unit of height (≈ 60° from the spine). */
const SLANT = 0.55;
const INSET = 16;

export const fishbone: StructureFn = (ctx, id, depth, variant) => {
  const sx = variant === "left" ? -1 : 1; // which way the head faces
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const root = block.add(
    id,
    { x: 0, y: -m.height / 2, width: m.width, height: m.height },
    sx === 1 ? "left" : "right",
    "x",
  );
  const mains = ctx.children(id);
  if (mains.length === 0) return block;

  const spineStart = sx === 1 ? root.x : root.x + root.width;
  // Positions along the spine are measured as distance towards the tail ("t").
  const gap = ctx.options.siblingGap * 1.5;
  const nextFree = { above: 24, below: 24 };
  let lastT = -Infinity;
  let farT = 24;
  let lastId = id;
  mains.forEach((main, i) => {
    const above = i % 2 === 0;
    const branch = bone(ctx, main, depth + 1, above, sx);
    branch.connect(id, main, boneLine(branch, above), depth + 1);
    const b = branch.bounds;
    // Branch extent in t relative to its attach point (x = 0 locally).
    const tNear = sx === 1 ? -(b.x + b.width) : b.x;
    const tFar = sx === 1 ? -b.x : b.x + b.width;
    const side = above ? "above" : "below";
    const t = Math.max(nextFree[side] - tNear, lastT + 40);
    ctx.place(block, branch, spineStart - sx * t, 0, "x");
    nextFree[side] = t + tFar + gap;
    lastT = t;
    farT = Math.max(farT, t + tFar);
    lastId = main;
  });
  block.connect(
    id,
    lastId,
    line(spineStart, 0, spineStart - sx * (farT + 24), 0),
    depth + 1,
    "spine",
    `spine:${id}`,
  );
  return block;
};

/** The bone from the main topic down/up to the spine attach point at (0, 0). */
function boneLine(branch: Block, above: boolean) {
  const r = branch.root;
  const y = above ? r.y + r.height : r.y;
  return line(r.x + r.width / 2, y, 0, 0);
}

/** One main topic with its subtopics, laid out so the bone meets the spine at (0, 0). */
function bone(ctx: LayoutCtx, main: string, depth: number, above: boolean, sx: number): Block {
  const vGap = Math.max(6, ctx.options.siblingGap * 0.6);
  const mm = ctx.measure(main, depth);
  const kids = ctx.childBlocks(main, depth, {
    type: "logic",
    variant: sx === 1 ? "left" : "right",
  });
  const kidsH = stackedSize(
    kids.map((k) => k.bounds.height),
    vGap,
  );
  const H = Math.max(48, INSET * 2 + kidsH);
  const mx = -sx * SLANT * H; // bone end at the main topic
  const block = new Block(main);
  block.add(
    main,
    { x: mx - mm.width / 2, y: above ? -H - mm.height : H, width: mm.width, height: mm.height },
    sx === 1 ? "left" : "right",
    "x",
  );
  const boneX = (y: number) => (mx * Math.abs(y)) / H;

  let cursor = above ? -H + INSET : H - INSET;
  for (const kid of kids) {
    const b = kid.bounds;
    const dy = above ? cursor - b.y : cursor - (b.y + b.height);
    const r = kid.root;
    const cy = r.y + dy + r.height / 2;
    const at = boneX(cy);
    const dx = sx === 1 ? at - 8 - (r.x + r.width) : at + 8 - r.x;
    ctx.place(block, kid, dx, dy, "y");
    cursor += above ? b.height + vGap : -(b.height + vGap);
    const k = kid.root;
    const edge = sx === 1 ? k.x + k.width : k.x;
    block.connect(
      main,
      kid.rootId,
      line(edge, k.y + k.height / 2, boneX(k.y + k.height / 2), k.y + k.height / 2),
      depth + 1,
    );
  }
  return block;
}
