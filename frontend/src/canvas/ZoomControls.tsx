import { Crosshair, Map as MapIcon, Maximize, Minus, Plus } from "lucide-react";
import { useViewStore } from "@/features/views/viewStore";
import { MAX_ZOOM, MIN_ZOOM, useCanvasStore } from "./canvasStore";

export function ZoomControls() {
  const k = useCanvasStore((s) => s.viewport.k);
  const { zoomAt, zoomTo, fitToScreen, centerRoot } = useCanvasStore.getState();
  const minimap = useViewStore((s) => s.minimap);
  const setMinimap = useViewStore((s) => s.setMinimap);
  const btn =
    "flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-900/[0.06] hover:text-slate-900 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-white/10";
  return (
    <div
      className="card absolute bottom-4 right-4 flex items-center gap-0.5 rounded-full p-1 shadow-lift"
      role="toolbar"
      aria-label="Zoom"
    >
      <button
        className={btn}
        onClick={() => zoomAt(1 / 1.2)}
        disabled={k <= MIN_ZOOM}
        aria-label="Zoom out"
        title="Zoom out"
      >
        <Minus className="h-4 w-4" />
      </button>
      <button
        className="h-8 w-14 rounded-full text-xs font-bold tabular-nums hover:bg-slate-900/[0.06] dark:hover:bg-white/10"
        onClick={() => zoomTo(1)}
        aria-label={`Zoom ${Math.round(k * 100)}%, reset to 100%`}
        title="Reset to 100%"
      >
        {Math.round(k * 100)}%
      </button>
      <button
        className={btn}
        onClick={() => zoomAt(1.2)}
        disabled={k >= MAX_ZOOM}
        aria-label="Zoom in"
        title="Zoom in"
      >
        <Plus className="h-4 w-4" />
      </button>
      <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-white/15" />
      <button
        className={btn}
        onClick={fitToScreen}
        aria-label="Fit to screen"
        title="Fit to screen"
      >
        <Maximize className="h-4 w-4" />
      </button>
      <button
        className={btn}
        onClick={centerRoot}
        aria-label="Centre on central topic"
        title="Centre on central topic"
      >
        <Crosshair className="h-4 w-4" />
      </button>
      <button
        className={`${btn} max-md:hidden ${minimap ? "bg-brand-gradient text-white hover:text-white" : ""}`}
        onClick={() => setMinimap(!minimap)}
        aria-label={minimap ? "Hide minimap" : "Show minimap"}
        aria-pressed={minimap}
        title="Minimap"
      >
        <MapIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
