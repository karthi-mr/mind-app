/** Where would dragged topics land if dropped at a world point? */
import type { Axis, Box, LayoutResult } from "@/layout/types";
import { subtreeIds } from "@/store/topicOps";
import type { SheetContent } from "@/types/sheet";

export type DropTarget =
  | { kind: "child"; targetId: string; parentId: string }
  | { kind: "before" | "after"; targetId: string; parentId: string; index: number; axis: Axis };

/** Extra reach past a topic's outer edge (where its children grow) that still counts as "child". */
const OUTER_REACH = 32;
const PAD = 6;

/** The hit area: the box plus padding, reaching further on the side children grow from. */
function hitArea(box: Box, dir: string | undefined): Box {
  const l = dir === "left" ? OUTER_REACH : 0;
  const r = dir === "right" ? OUTER_REACH : 0;
  const t = dir === "up" ? OUTER_REACH : 0;
  const b = dir === "down" ? OUTER_REACH : 0;
  return {
    x: box.x - PAD - l,
    y: box.y - PAD - t,
    width: box.width + PAD * 2 + l + r,
    height: box.height + PAD * 2 + t + b,
  };
}

export function computeDrop(
  sheet: SheetContent,
  layout: LayoutResult,
  dragged: string[],
  p: { x: number; y: number },
): DropTarget | null {
  const excluded = new Set(dragged.flatMap((id) => subtreeIds(sheet, id)));
  for (const [id, box] of layout.boxes) {
    if (excluded.has(id)) continue;
    const area = hitArea(box, layout.directions.get(id));
    if (p.x < area.x || p.x > area.x + area.width || p.y < area.y || p.y > area.y + area.height)
      continue;

    const topic = sheet.topics[id];
    if (!topic) continue;
    const parent = topic.parentId ? sheet.topics[topic.parentId] : undefined;
    // Siblings lined up along x (org charts, timelines) take before/after from the left/right edges.
    const axis = layout.siblingAxes.get(id) ?? "y";
    const inside =
      axis === "y"
        ? p.x >= box.x && p.x <= box.x + box.width
        : p.y >= box.y && p.y <= box.y + box.height;
    const rel = axis === "x" ? (p.x - box.x) / box.width : (p.y - box.y) / box.height;
    if (parent && inside && (rel < 0.25 || rel > 0.75)) {
      const at = parent.children.indexOf(id);
      return rel < 0.25
        ? { kind: "before", targetId: id, parentId: parent.id, index: at, axis }
        : { kind: "after", targetId: id, parentId: parent.id, index: at + 1, axis };
    }
    return { kind: "child", targetId: id, parentId: id };
  }
  return null;
}
