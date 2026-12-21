/**
 * Tree table: the outline as nested table cells. The central topic is a header row; each
 * topic's cell sits left of the cells of its children, and spans their combined height.
 * A branch with its own structure override is drawn inside its cell as one block.
 */
import { Block } from "./block";
import type { LayoutCtx, StructureFn } from "./engine";
import { rect, type Path } from "./path";
import type { Size } from "./types";

const PAD = 10;

interface Ctx {
  ctx: LayoutCtx;
  block: Block;
  rootDepth: number;
  colW: number[];
  right: number;
  grid: Path;
  /** Branches with a different structure, laid out up front. */
  nested: Map<string, Block>;
}

export const treeTable: StructureFn = (ctx, id, depth) => {
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const kids = ctx.children(id);
  if (kids.length === 0) {
    block.add(id, { x: 0, y: 0, width: m.width, height: m.height }, "right", "y");
    return block;
  }

  const nested = new Map<string, Block>();
  const colW: number[] = [];
  const measureLevel = (tid: string, level: number) => {
    const override = ctx.topic(tid).structureOverride;
    let size: Size;
    if (override) {
      const sub = ctx.subtree(tid, depth + level, { type: "treeTable", variant: null });
      nested.set(tid, sub);
      size = sub.bounds;
    } else {
      size = ctx.measure(tid, depth + level);
    }
    colW[level - 1] = Math.max(colW[level - 1] ?? 0, size.width + PAD * 2);
    if (!override) for (const c of ctx.children(tid)) measureLevel(c, level + 1);
  };
  for (const k of kids) measureLevel(k, 1);

  const tableW = Math.max(
    m.width + PAD * 2,
    colW.reduce((a, b) => a + b, 0),
  );
  // Stretch the last column so the table is at least as wide as the header.
  const extra = tableW - colW.reduce((a, b) => a + b, 0);
  colW[colW.length - 1] = (colW[colW.length - 1] ?? 0) + extra;

  const headH = m.height + PAD * 2;
  block.add(
    id,
    { x: (tableW - m.width) / 2, y: PAD, width: m.width, height: m.height },
    "right",
    "y",
  );
  const t: Ctx = {
    ctx,
    block,
    rootDepth: depth,
    colW,
    right: tableW,
    grid: [...rect(0, 0, tableW, headH)],
    nested,
  };

  let y = headH;
  for (const k of kids) y += row(t, k, 1, 0, y);
  block.connect(id, kids[0] as string, t.grid, depth + 1, "grid", `grid:${id}`);
  return block;
};

/** Lay out one topic's cell (and its children's cells); returns the cell height. */
function row(t: Ctx, id: string, level: number, x: number, y: number): number {
  const sub = t.nested.get(id);
  const w = t.colW[level - 1] as number;
  const kids = sub ? [] : t.ctx.children(id);
  let kidsH = 0;
  for (const k of kids) kidsH += row(t, k, level + 1, x + w, y + kidsH);

  if (sub) {
    const b = sub.bounds;
    t.ctx.place(t.block, sub, x + PAD - b.x, y + PAD - b.y, "y");
  } else {
    const m = t.ctx.measure(id, t.rootDepth + level);
    t.block.add(id, { x: x + PAD, y: y + PAD, width: m.width, height: m.height }, "right", "y");
  }
  const own = (sub ? sub.bounds.height : (t.ctx.measures.get(id)?.height ?? 0)) + PAD * 2;
  const h = Math.max(own, kidsH);
  // A leaf cell runs to the table's right edge; a parent's spare space below its children is one blank cell.
  t.grid.push(...rect(x, y, kids.length ? w : t.right - x, h));
  if (kids.length && kidsH < h) t.grid.push(...rect(x + w, y + kidsH, t.right - x - w, h - kidsH));
  return h;
}
