/**
 * Connector geometry kept as numbers until the end, so a laid-out subtree can be moved as a
 * block cheaply. Only absolute M/L/C/Q commands (x,y pairs) are used.
 */
export interface Seg {
  c: "M" | "L" | "C" | "Q" | "Z";
  p: number[];
}
export type Path = Seg[];

const r = (n: number) => Math.round(n * 10) / 10;

export function translatePath(path: Path, dx: number, dy: number): void {
  for (const seg of path) {
    for (let i = 0; i < seg.p.length; i++)
      seg.p[i] = (seg.p[i] as number) + (i % 2 === 0 ? dx : dy);
  }
}

export function pathToString(path: Path): string {
  return path
    .map((s) => {
      const pairs: string[] = [];
      for (let i = 0; i < s.p.length; i += 2)
        pairs.push(`${r(s.p[i] as number)},${r(s.p[i + 1] as number)}`);
      return s.c === "Z" ? "Z" : `${s.c}${pairs.join(" ")}`;
    })
    .join(" ");
}

/** Every point a path passes through or pulls towards (for bounds). */
export function pathPoints(path: Path): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (const s of path)
    for (let i = 0; i < s.p.length; i += 2)
      pts.push({ x: s.p[i] as number, y: s.p[i + 1] as number });
  return pts;
}

export const line = (x1: number, y1: number, x2: number, y2: number): Path => [
  { c: "M", p: [x1, y1] },
  { c: "L", p: [x2, y2] },
];

export function polyline(points: [number, number][]): Path {
  return points.map(([x, y], i) => ({ c: i === 0 ? "M" : "L", p: [x, y] }));
}

/** Horizontal S-curve: leaves and arrives horizontally. */
export function hCurve(x1: number, y1: number, x2: number, y2: number): Path {
  const mx = (x1 + x2) / 2;
  return [
    { c: "M", p: [x1, y1] },
    { c: "C", p: [mx, y1, mx, y2, x2, y2] },
  ];
}

/** A filled curve that thins from `w` wide at the parent to a point at the child. */
export function taperedCurve(x1: number, y1: number, x2: number, y2: number, w: number): Path {
  const mx = (x1 + x2) / 2;
  const h = w / 2;
  return [
    { c: "M", p: [x1, y1 - h] },
    { c: "C", p: [mx, y1 - h, mx, y2 - 0.5, x2, y2 - 0.5] },
    { c: "L", p: [x2, y2 + 0.5] },
    { c: "C", p: [mx, y2 + 0.5, mx, y1 + h, x1, y1 + h] },
    { c: "Z", p: [] },
  ];
}

/** Elbow that runs horizontally, turns at `midX`, then horizontally again. */
export function hElbow(x1: number, y1: number, x2: number, y2: number, midX = (x1 + x2) / 2): Path {
  return polyline([
    [x1, y1],
    [midX, y1],
    [midX, y2],
    [x2, y2],
  ]);
}

/** Elbow that runs vertically, turns at `midY`, then vertically again (org charts). */
export function vElbow(x1: number, y1: number, x2: number, y2: number, midY = (y1 + y2) / 2): Path {
  return polyline([
    [x1, y1],
    [x1, midY],
    [x2, midY],
    [x2, y2],
  ]);
}

/** Rectangle outline (table and matrix cell borders). */
export function rect(x: number, y: number, w: number, h: number): Path {
  return polyline([
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x, y],
  ]);
}

/**
 * A curly brace along x = `x` from y1 to y2, its tip pointing towards `tipX` at height ym.
 * Works for both directions: the tip side is wherever tipX is.
 */
export function brace(x: number, y1: number, y2: number, ym: number, tipX: number): Path {
  const s = Math.sign(tipX - x) || -1; // direction the tip points
  const k = Math.min(8, Math.abs(y2 - y1) / 4 || 4);
  const ymid = Math.min(Math.max(ym, y1 + k), y2 - k);
  return [
    { c: "M", p: [x - s * k, y1] },
    { c: "Q", p: [x, y1, x, y1 + k] },
    { c: "L", p: [x, ymid - k] },
    { c: "Q", p: [x, ymid, tipX, ymid] },
    { c: "Q", p: [x, ymid, x, ymid + k] },
    { c: "L", p: [x, y2 - k] },
    { c: "Q", p: [x, y2, x - s * k, y2] },
  ];
}
