/**
 * A laid-out subtree. Structures build blocks in local coordinates; a parent then moves a
 * child block as one rigid unit, which is what lets a branch use a different structure.
 */
import { pathPoints, translatePath, type Path } from "./path";
import type { Axis, Box, ConnectorKind, Direction } from "./types";

export interface BlockConnector {
  id: string;
  from: string;
  to: string;
  path: Path;
  depth: number;
  kind: ConnectorKind;
  filled?: boolean;
}

export class Block {
  readonly boxes = new Map<string, Box>();
  /** Which way each topic's children grow (used for collapse toggles and drop targets). */
  readonly directions = new Map<string, Direction>();
  /** Axis along which each topic's siblings are arranged (for drop before/after). */
  readonly axes = new Map<string, Axis>();
  readonly connectors: BlockConnector[] = [];
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;

  constructor(readonly rootId: string) {}

  get root(): Box {
    const box = this.boxes.get(this.rootId);
    if (!box) throw new Error(`Block root ${this.rootId} not placed`);
    return box;
  }

  get bounds(): Box {
    if (this.minX === Infinity) return { x: 0, y: 0, width: 0, height: 0 };
    return {
      x: this.minX,
      y: this.minY,
      width: this.maxX - this.minX,
      height: this.maxY - this.minY,
    };
  }

  /** Grow the bounds to include a rectangle (boxes, decorations). */
  include(b: Box): void {
    this.minX = Math.min(this.minX, b.x);
    this.minY = Math.min(this.minY, b.y);
    this.maxX = Math.max(this.maxX, b.x + b.width);
    this.maxY = Math.max(this.maxY, b.y + b.height);
  }

  add(id: string, box: Box, direction: Direction, axis: Axis): Box {
    this.boxes.set(id, box);
    this.directions.set(id, direction);
    if (!this.axes.has(id)) this.axes.set(id, axis);
    this.include(box);
    return box;
  }

  connect(
    from: string,
    to: string,
    path: Path,
    depth: number,
    kind: ConnectorKind = "branch",
    id = to,
    filled = false,
  ): void {
    this.connectors.push({ id, from, to, path, depth, kind, filled });
    for (const p of pathPoints(path)) this.include({ x: p.x, y: p.y, width: 0, height: 0 });
  }

  translate(dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    for (const b of this.boxes.values()) {
      b.x += dx;
      b.y += dy;
    }
    for (const c of this.connectors) translatePath(c.path, dx, dy);
    this.minX += dx;
    this.maxX += dx;
    this.minY += dy;
    this.maxY += dy;
  }

  /** Take over everything from a (positioned) child block. */
  absorb(child: Block, axis: Axis): void {
    for (const [id, box] of child.boxes) this.boxes.set(id, box);
    for (const [id, d] of child.directions) this.directions.set(id, d);
    for (const [id, a] of child.axes) this.axes.set(id, a);
    this.axes.set(child.rootId, axis);
    for (const c of child.connectors) this.connectors.push(c);
    if (child.boxes.size) this.include(child.bounds);
  }
}
