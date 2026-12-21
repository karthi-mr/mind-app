/**
 * Matrix: the central topic is a title above a grid. Each main topic is a row header; its
 * subtopics fill that row's cells left to right (each cell may hold a whole branch).
 */
import { Block } from "./block";
import type { StructureFn } from "./engine";
import { line, rect, type Path } from "./path";

const PAD = 12;
const MIN_CELL = 80;

export const matrix: StructureFn = (ctx, id, depth) => {
  const m = ctx.measure(id, depth);
  const block = new Block(id);
  const rows = ctx.children(id);
  const cells = rows.map((r) => ctx.childBlocks(r, depth + 1, { type: "logic", variant: "right" }));
  const heads = rows.map((r) => ctx.measure(r, depth + 1));
  const cols = Math.max(0, ...cells.map((c) => c.length));

  const colW = [Math.max(MIN_CELL, ...heads.map((h) => h.width)) + PAD * 2];
  for (let c = 0; c < cols; c++) {
    colW.push(Math.max(MIN_CELL, ...cells.map((row) => row[c]?.bounds.width ?? 0)) + PAD * 2);
  }
  const rowH = rows.map(
    (_, r) =>
      Math.max(heads[r]?.height ?? 0, ...(cells[r] ?? []).map((k) => k.bounds.height)) + PAD * 2,
  );
  const width = colW.reduce((a, b) => a + b, 0);
  const height = rowH.reduce((a, b) => a + b, 0);

  const title = block.add(
    id,
    { x: (Math.max(width, m.width) - m.width) / 2, y: 0, width: m.width, height: m.height },
    "down",
    "y",
  );
  if (rows.length === 0) return block;

  const gridTop = title.height + ctx.options.levelGap * 0.75;
  const gridLeft = (Math.max(width, m.width) - width) / 2;
  let y = gridTop;
  rows.forEach((rowId, r) => {
    const h = rowH[r] as number;
    const head = heads[r] as { width: number; height: number };
    block.add(
      rowId,
      { x: gridLeft + PAD, y: y + (h - head.height) / 2, width: head.width, height: head.height },
      "right",
      "y",
    );
    let x = gridLeft + (colW[0] as number);
    (cells[r] ?? []).forEach((kid, c) => {
      const b = kid.bounds;
      ctx.place(block, kid, x + PAD - b.x, y + (h - b.height) / 2 - b.y, "x");
      x += colW[c + 1] as number;
    });
    y += h;
  });

  const grid: Path = [...rect(gridLeft, gridTop, width, height)];
  let gy = gridTop;
  for (const h of rowH.slice(0, -1)) {
    gy += h;
    grid.push(...line(gridLeft, gy, gridLeft + width, gy));
  }
  let gx = gridLeft;
  for (const w of colW.slice(0, -1)) {
    gx += w;
    grid.push(...line(gx, gridTop, gx, gridTop + height));
  }
  block.connect(id, rows[0] as string, grid, depth + 1, "grid", `grid:${id}`);
  block.connect(
    id,
    rows[0] as string,
    line(title.x + title.width / 2, title.y + title.height, title.x + title.width / 2, gridTop),
    depth + 1,
    "spine",
    `spine:${id}`,
  );
  return block;
};
