/** Overview of the whole map with the visible area; click or drag to move there. */
import { useRef, type PointerEvent } from "react";
import { useDocStore } from "@/store/documentStore";
import { useViewStore } from "@/features/views/viewStore";
import { useCanvasStore } from "./canvasStore";

const W = 180;
const H = 120;
const PAD = 6;

export function Minimap({ background, topicColor }: { background: string; topicColor: string }) {
  const layout = useCanvasStore((s) => s.layout);
  const viewport = useCanvasStore((s) => s.viewport);
  const size = useCanvasStore((s) => s.size);
  const selection = useDocStore((s) => s.selection);
  const on = useViewStore((s) => s.minimap);
  const dragging = useRef(false);
  if (!on || !layout || size.width === 0) return null;

  const b = layout.bounds;
  const k = Math.min((W - PAD * 2) / Math.max(b.width, 1), (H - PAD * 2) / Math.max(b.height, 1));
  const ox = PAD + (W - PAD * 2 - b.width * k) / 2 - b.x * k;
  const oy = PAD + (H - PAD * 2 - b.height * k) / 2 - b.y * k;
  // Visible world rectangle.
  const vx = -viewport.x / viewport.k;
  const vy = -viewport.y / viewport.k;
  const vw = size.width / viewport.k;
  const vh = size.height / viewport.k;
  const selected = new Set(selection);

  const moveTo = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const wx = (e.clientX - rect.left - ox) / k;
    const wy = (e.clientY - rect.top - oy) / k;
    const c = useCanvasStore.getState();
    c.setViewport({
      ...c.viewport,
      x: size.width / 2 - wx * c.viewport.k,
      y: size.height / 2 - wy * c.viewport.k,
    });
  };

  return (
    <div
      // No room for it on a phone, where it would sit under the zoom bar.
      className="card absolute bottom-4 left-4 overflow-hidden rounded-2xl p-0 shadow-lift max-md:hidden"
      style={{ background }}
    >
      <svg
        width={W}
        height={H}
        role="img"
        aria-label="Minimap: click to move the view"
        className="block cursor-pointer touch-none"
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          moveTo(e);
        }}
        onPointerMove={(e) => dragging.current && moveTo(e)}
        onPointerUp={() => (dragging.current = false)}
        data-testid="minimap"
      >
        {[...layout.boxes].map(([id, box]) => (
          <rect
            key={id}
            x={ox + box.x * k}
            y={oy + box.y * k}
            width={Math.max(box.width * k, 1.5)}
            height={Math.max(box.height * k, 1.5)}
            rx={1}
            fill={selected.has(id) ? "#f97316" : topicColor}
            opacity={selected.has(id) ? 1 : 0.6}
          />
        ))}
        <rect
          x={ox + vx * k}
          y={oy + vy * k}
          width={vw * k}
          height={vh * k}
          fill="#3b82f6"
          fillOpacity={0.08}
          stroke="#3b82f6"
          strokeWidth={1.5}
          rx={2}
          data-testid="minimap-viewport"
        />
      </svg>
    </div>
  );
}
