/** Viewport (pan/zoom) and the latest layout, shared by the canvas, toolbar and commands. */
import { create } from "zustand";
import type { Box, LayoutResult } from "@/layout/types";

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;

export interface Viewport {
  /** Screen = world * k + (x, y) */
  x: number;
  y: number;
  k: number;
}

interface CanvasState {
  viewport: Viewport;
  size: { width: number; height: number };
  layout: LayoutResult | null;
  setViewport: (v: Viewport) => void;
  panBy: (dx: number, dy: number) => void;
  setSize: (width: number, height: number) => void;
  setLayout: (layout: LayoutResult) => void;
  /** Zoom by `factor` keeping the screen point (sx, sy) fixed (defaults to the centre). */
  zoomAt: (factor: number, sx?: number, sy?: number) => void;
  zoomTo: (k: number) => void;
  fitToScreen: () => void;
  centerOn: (box: Box) => void;
  centerRoot: () => void;
  /** Pan just enough to bring a box into view. */
  ensureVisible: (box: Box) => void;
  /** Drawing a new relationship: from this topic to wherever the pointer is. */
  linking: { from: string; point: { x: number; y: number } | null } | null;
  setLinking: (linking: CanvasState["linking"]) => void;
}

const clampZoom = (k: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));

export const useCanvasStore = create<CanvasState>()((set, get) => ({
  viewport: { x: 0, y: 0, k: 1 },
  size: { width: 0, height: 0 },
  layout: null,
  linking: null,
  setLinking: (linking) => set({ linking }),

  setViewport: (viewport) => set({ viewport }),
  panBy: (dx, dy) => {
    const v = get().viewport;
    set({ viewport: { ...v, x: v.x + dx, y: v.y + dy } });
  },
  setSize: (width, height) => set({ size: { width, height } }),
  setLayout: (layout) => set({ layout }),

  zoomAt: (factor, sx, sy) => {
    const { viewport: v, size } = get();
    const px = sx ?? size.width / 2;
    const py = sy ?? size.height / 2;
    const k = clampZoom(v.k * factor);
    const ratio = k / v.k;
    set({ viewport: { k, x: px - (px - v.x) * ratio, y: py - (py - v.y) * ratio } });
  },

  zoomTo: (k) => get().zoomAt(k / get().viewport.k),

  fitToScreen: () => {
    const { layout, size } = get();
    if (!layout || size.width === 0) return;
    const b = layout.bounds;
    const pad = 48;
    const k = clampZoom(
      Math.min(
        1.5,
        (size.width - pad * 2) / Math.max(b.width, 1),
        (size.height - pad * 2) / Math.max(b.height, 1),
      ),
    );
    set({
      viewport: {
        k,
        x: size.width / 2 - (b.x + b.width / 2) * k,
        y: size.height / 2 - (b.y + b.height / 2) * k,
      },
    });
  },

  centerOn: (box) => {
    const { viewport: v, size } = get();
    set({
      viewport: {
        k: v.k,
        x: size.width / 2 - (box.x + box.width / 2) * v.k,
        y: size.height / 2 - (box.y + box.height / 2) * v.k,
      },
    });
  },

  centerRoot: () => {
    const { layout } = get();
    if (!layout) return;
    // The central topic is the one at depth 0.
    for (const [id, depth] of layout.depths) {
      const box = layout.boxes.get(id);
      if (depth === 0 && box) return get().centerOn(box);
    }
  },

  ensureVisible: (box) => {
    const { viewport: v, size } = get();
    const margin = 40;
    const left = box.x * v.k + v.x;
    const top = box.y * v.k + v.y;
    const right = left + box.width * v.k;
    const bottom = top + box.height * v.k;
    let dx = 0;
    let dy = 0;
    if (left < margin) dx = margin - left;
    else if (right > size.width - margin) dx = size.width - margin - right;
    if (top < margin) dy = margin - top;
    else if (bottom > size.height - margin) dy = size.height - margin - bottom;
    if (dx || dy) set({ viewport: { ...v, x: v.x + dx, y: v.y + dy } });
  },
}));

export function screenToWorld(v: Viewport, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - v.x) / v.k, y: (sy - v.y) / v.k };
}
