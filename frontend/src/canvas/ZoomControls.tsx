import { Crosshair, Map as MapIcon, Maximize, Minus, Plus } from "lucide-react";
import { useViewStore } from "@/features/views/viewStore";
import { MAX_ZOOM, MIN_ZOOM, useCanvasStore } from "./canvasStore";

export function ZoomControls() {
  const k = useCanvasStore((s) => s.viewport.k);
  const { zoomAt, zoomTo, fitToScreen, centerRoot } = useCanvasStore.getState();
  const minimap = useViewStore((s) => s.minimap);
  const setMinimap = useViewStore((s) => s.setMinimap);
  const btn =
    "flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800";
  return (
    <div
      className="card absolute bottom-4 right-4 flex items-center gap-0.5 p-1 shadow-md"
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
        className="h-8 w-14 rounded-md text-xs font-medium tabular-nums hover:bg-slate-100 dark:hover:bg-slate-800"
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
      <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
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
        className={`${btn} ${minimap ? "text-brand-600 dark:text-brand-300" : ""}`}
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
