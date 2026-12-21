/** Outline paths for topic shapes, in the topic's local coordinates (0, 0)–(w, h). */
import type { DashStyle, TopicShape } from "@/types/sheet";

export function shapePath(shape: TopicShape | "callout", w: number, h: number, inset = 0): string {
  const x0 = -inset;
  const y0 = -inset;
  const x1 = w + inset;
  const y1 = h + inset;
  const W = x1 - x0;
  const H = y1 - y0;
  const roundRect = (r: number) => {
    const rr = Math.min(r, W / 2, H / 2);
    return `M${x0 + rr},${y0} H${x1 - rr} A${rr},${rr} 0 0 1 ${x1},${y0 + rr} V${y1 - rr} A${rr},${rr} 0 0 1 ${x1 - rr},${y1} H${x0 + rr} A${rr},${rr} 0 0 1 ${x0},${y1 - rr} V${y0 + rr} A${rr},${rr} 0 0 1 ${x0 + rr},${y0} Z`;
  };
  switch (shape) {
    case "rect":
      return roundRect(Math.min(2, W / 2));
    case "capsule":
      return roundRect(H / 2);
    case "ellipse": {
      const rx = W / 2;
      const ry = H / 2;
      return `M${x0},${y0 + ry} A${rx},${ry} 0 1 1 ${x1},${y0 + ry} A${rx},${ry} 0 1 1 ${x0},${y0 + ry} Z`;
    }
    case "diamond":
      return `M${x0 + W / 2},${y0} L${x1},${y0 + H / 2} L${x0 + W / 2},${y1} L${x0},${y0 + H / 2} Z`;
    default:
      // rounded, callout, and the frame of underline/none (used for selection)
      return roundRect(Math.min(10, H / 3) + inset);
  }
}

export function dashArray(dash: DashStyle | undefined, width: number): string | undefined {
  if (dash === "dashed") return `${Math.max(4, width * 4)} ${Math.max(3, width * 3)}`;
  if (dash === "dotted") return `0 ${Math.max(3, width * 2.5)}`;
  return undefined;
}
