/**
 * Trackpad pinches send many small deltas; a mouse wheel sends ~100px (or 3 "lines" in
 * Firefox) per notch. Zoom proportionally for the former, ~15% per notch for the latter.
 */
export function wheelZoomFactor(e: Pick<WheelEvent, "deltaY" | "deltaMode">): number {
  const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  const step = Math.abs(delta) >= 50 ? Math.sign(delta) * 0.14 : delta * 0.01;
  return Math.exp(-step);
}
