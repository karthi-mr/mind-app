/** Spatial arrow-key navigation: works for any structure because it only looks at boxes. */
import type { Box } from "@/layout/types";

export type NavDirection = "up" | "down" | "left" | "right";

const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

export function findNeighbor(
  boxes: ReadonlyMap<string, Box>,
  fromId: string,
  dir: NavDirection,
): string | null {
  const from = boxes.get(fromId);
  if (!from) return null;
  const c = center(from);
  let best: string | null = null;
  let bestScore = Infinity;

  for (const [id, box] of boxes) {
    if (id === fromId) continue;
    const o = center(box);
    const dx = o.x - c.x;
    const dy = o.y - c.y;
    // Distance along the direction of travel, and the sideways offset.
    const along = dir === "right" ? dx : dir === "left" ? -dx : dir === "down" ? dy : -dy;
    const across = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
    if (along <= 1) continue;
    // Must lie roughly in the direction of travel (about a 35° cone, measured edge-to-edge so
    // tall/wide boxes still count); sideways distance is penalised heavily.
    const gapAcross = Math.max(
      0,
      across -
        (dir === "left" || dir === "right"
          ? (from.height + box.height) / 2
          : (from.width + box.width) / 2),
    );
    if (gapAcross > along * 0.7) continue;
    const score = along + gapAcross * 4;
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}
