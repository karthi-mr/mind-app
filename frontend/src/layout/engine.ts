/**
 * Shared machinery for the structure algorithms. Each structure is a `StructureFn` that lays
 * out one subtree as a Block; `subtree()` picks the algorithm, honouring a branch's
 * `structureOverride`, so any branch can use a different structure from its parent.
 */
import type { LineStyle, SheetContent, StructureType, Topic } from "@/types/sheet";
import { Block } from "./block";
import type { Axis, Box, LayoutOptions, MeasureFn, TopicMeasure } from "./types";

export interface StructureSpec {
  type: StructureType;
  variant: string | null;
}

export type StructureFn = (
  ctx: LayoutCtx,
  id: string,
  depth: number,
  variant: string | null,
) => Block;

export type StructureRegistry = Record<StructureType, StructureFn>;

export class LayoutCtx {
  readonly measures = new Map<string, TopicMeasure>();
  readonly depths = new Map<string, number>();

  constructor(
    readonly sheet: SheetContent,
    private readonly measureFn: MeasureFn,
    readonly options: LayoutOptions,
    private readonly registry: StructureRegistry,
  ) {}

  topic(id: string): Topic {
    const t = this.sheet.topics[id];
    if (!t) throw new Error(`Unknown topic ${id}`);
    return t;
  }

  measure(id: string, depth: number): TopicMeasure {
    const cached = this.measures.get(id);
    if (cached) return cached;
    const m = this.measureFn(this.topic(id), depth);
    this.measures.set(id, m);
    this.depths.set(id, depth);
    return m;
  }

  /** The branch line style for lines from `id` to its children. */
  lineStyle(id: string, fallback: LineStyle): LineStyle {
    return this.options.lineStyleOf?.(id) ?? fallback;
  }

  /** Children that are drawn: none when the topic is collapsed. */
  children(id: string): string[] {
    const t = this.sheet.topics[id];
    if (!t || t.collapsed) return [];
    return t.children.filter((c) => c in this.sheet.topics);
  }

  /** The structure a subtree actually uses: its own override, else what it inherits. */
  specFor(id: string, inherited: StructureSpec): StructureSpec {
    const o = this.sheet.topics[id]?.structureOverride;
    return o ? { type: o.type, variant: o.variant ?? null } : inherited;
  }

  subtree(id: string, depth: number, inherited: StructureSpec): Block {
    const spec = this.specFor(id, inherited);
    return this.registry[spec.type](this, id, depth, spec.variant);
  }

  childBlocks(id: string, depth: number, inherited: StructureSpec): Block[] {
    return this.children(id).map((c) => this.subtree(c, depth + 1, inherited));
  }

  /**
   * Move a child block by (dx, dy) plus the user's manual nudge for that topic, then merge it
   * into the parent block. Nudges are applied after packing, so they never push siblings.
   */
  place(parent: Block, child: Block, dx: number, dy: number, axis: Axis): void {
    const off = this.sheet.topics[child.rootId]?.offset;
    child.translate(dx + (off?.x ?? 0), dy + (off?.y ?? 0));
    parent.absorb(child, axis);
  }
}

/** Sum of sizes plus gaps between them. */
export function stackedSize(sizes: number[], gap: number): number {
  return sizes.reduce((a, b) => a + b, 0) + gap * Math.max(0, sizes.length - 1);
}

/**
 * Smallest shift ≥ `start` along `axis` that keeps every box of `moving` (already offset by
 * `cross` on the other axis) at least `gap` away from every box in `fixed`.
 * Used where branches alternate sides and can reach into each other's space (timelines).
 */
export function clearShift(
  fixed: Iterable<Box>,
  moving: Iterable<Box>,
  axis: Axis,
  start: number,
  cross: number,
  gap: number,
): number {
  const fixedList = [...fixed];
  const movingList = [...moving];
  const along = (b: Box) => (axis === "x" ? [b.x, b.width] : [b.y, b.height]) as [number, number];
  const across = (b: Box) => (axis === "x" ? [b.y, b.height] : [b.x, b.width]) as [number, number];
  let shift = start;
  for (let moved = true; moved;) {
    moved = false;
    for (const m of movingList) {
      const [ma, ml] = along(m);
      const [mc, mw] = across(m);
      for (const f of fixedList) {
        const [fa, fl] = along(f);
        const [fc, fw] = across(f);
        if (mc + cross >= fc + fw + gap || fc >= mc + cross + mw + gap) continue;
        if (ma + shift >= fa + fl + gap || fa >= ma + shift + ml + gap) continue;
        shift = fa + fl + gap - ma;
        moved = true;
      }
    }
  }
  return shift;
}
