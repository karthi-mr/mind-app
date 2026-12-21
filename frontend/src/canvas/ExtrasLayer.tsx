/** Boundaries (under the tree) and relationships (over it), plus the line while linking. */
import type { BoundaryGeom, Box, RelationshipGeom } from "@/layout/types";
import type { ThemeDef } from "@/themes/themes";
import type { Boundary, Relationship } from "@/types/sheet";
import { FONT_FAMILY } from "@/layout/measure";
import { dashArray } from "./shapes";

/** A rectangle whose edges wobble gently (the "wave" boundary shape). */
function wavePath(b: Box): string {
  const step = 18;
  const amp = 3.5;
  const pts: string[] = [`M${b.x},${b.y}`];
  const edge = (x1: number, y1: number, x2: number, y2: number, nx: number, ny: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.max(2, Math.round(len / step));
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      const tm = (t0 + t1) / 2;
      const s = i % 2 === 0 ? amp : -amp;
      pts.push(
        `Q${x1 + (x2 - x1) * tm + nx * s},${y1 + (y2 - y1) * tm + ny * s} ${x1 + (x2 - x1) * t1},${y1 + (y2 - y1) * t1}`,
      );
    }
  };
  const r = b.x + b.width;
  const btm = b.y + b.height;
  edge(b.x, b.y, r, b.y, 0, -1);
  edge(r, b.y, r, btm, 1, 0);
  edge(r, btm, b.x, btm, 0, 1);
  edge(b.x, btm, b.x, b.y, -1, 0);
  return `${pts.join(" ")} Z`;
}

export function BoundaryLayer({
  geoms,
  boundaries,
  theme,
  selectedId,
}: {
  geoms: BoundaryGeom[];
  boundaries: Boundary[];
  theme: ThemeDef;
  selectedId: string | null;
}) {
  const byId = new Map(boundaries.map((b) => [b.id, b]));
  return (
    <g>
      {geoms.map((g) => {
        const b = byId.get(g.id);
        if (!b) return null;
        const color = b.style.borderColor ?? theme.ui.boundary;
        const fill = b.style.fill ?? theme.ui.boundary;
        const shape = b.style.shape ?? "rounded";
        const box = g.box;
        const selected = selectedId === g.id;
        const common = {
          fill,
          fillOpacity: b.style.fill ? 0.35 : 0.07,
          stroke: color,
          strokeWidth: selected ? 2.5 : 1.5,
          strokeDasharray: dashArray(b.style.borderDash ?? "dashed", 1.5),
        };
        return (
          <g
            key={g.id}
            data-boundary-id={g.id}
            style={{ cursor: "pointer" }}
            aria-label={`Boundary ${b.title}`}
          >
            {shape === "wave" ? (
              <path d={wavePath(box)} {...common} />
            ) : (
              <rect {...box} rx={shape === "rect" ? 2 : 14} {...common} />
            )}
            {b.title && (
              <g pointerEvents="none">
                <rect
                  x={box.x + 10}
                  y={box.y + 4}
                  height={18}
                  width={Math.min(box.width - 20, b.title.length * 7 + 16)}
                  rx={9}
                  fill={color}
                />
                <text
                  x={box.x + 18}
                  y={box.y + 17}
                  fontSize={11.5}
                  fontWeight={600}
                  fill="#ffffff"
                  fontFamily={FONT_FAMILY}
                >
                  {b.title.length > 40 ? `${b.title.slice(0, 39)}…` : b.title}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

/** A filled arrow head at `tip`, pointing away from `from`. */
function arrowHead(
  tip: { x: number; y: number },
  from: { x: number; y: number },
  size: number,
): string {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const bx = tip.x - ux * size;
  const by = tip.y - uy * size;
  const w = size * 0.55;
  return `M${tip.x},${tip.y} L${bx - uy * w},${by + ux * w} L${bx + uy * w},${by - ux * w} Z`;
}

export function RelationshipLayer({
  geoms,
  relationships,
  theme,
  selectedId,
  zoom,
}: {
  geoms: RelationshipGeom[];
  relationships: Relationship[];
  theme: ThemeDef;
  selectedId: string | null;
  zoom: number;
}) {
  const byId = new Map(relationships.map((r) => [r.id, r]));
  return (
    <g>
      {geoms.map((g) => {
        const r = byId.get(g.id);
        if (!r) return null;
        const color = r.style.color ?? theme.ui.relationship;
        const width = r.style.width ?? 2;
        const selected = selectedId === g.id;
        const head = Math.max(8, width * 4);
        const labelW = Math.min(240, r.label.length * 7 + 16);
        return (
          <g
            key={g.id}
            data-relationship-id={g.id}
            style={{ cursor: "pointer" }}
            aria-label={`Relationship ${r.label}`}
          >
            {/* Wide invisible stroke: easy to click. */}
            <path d={g.path} fill="none" stroke="transparent" strokeWidth={14 / zoom} />
            <path
              d={g.path}
              fill="none"
              stroke={color}
              strokeWidth={selected ? width + 1 : width}
              strokeDasharray={dashArray(r.style.dash ?? "dashed", width)}
              strokeLinecap="round"
              data-testid="relationship-line"
            />
            {(r.style.arrowEnd ?? true) && <path d={arrowHead(g.end, g.c2, head)} fill={color} />}
            {r.style.arrowStart && <path d={arrowHead(g.start, g.c1, head)} fill={color} />}
            {r.label && (
              <g>
                <rect
                  x={g.mid.x - labelW / 2}
                  y={g.mid.y - 11}
                  width={labelW}
                  height={22}
                  rx={6}
                  fill={theme.background}
                  stroke={color}
                  strokeWidth={1}
                />
                <text
                  x={g.mid.x}
                  y={g.mid.y + 4}
                  textAnchor="middle"
                  fontSize={12}
                  fill={color}
                  fontFamily={FONT_FAMILY}
                >
                  {r.label.length > 32 ? `${r.label.slice(0, 31)}…` : r.label}
                </text>
              </g>
            )}
            {selected && (
              <g>
                {([0, 1] as const).map((i) => {
                  const anchor = i === 0 ? g.start : g.end;
                  const cp = i === 0 ? g.c1 : g.c2;
                  return (
                    <g key={i}>
                      <path
                        d={`M${anchor.x},${anchor.y} L${cp.x},${cp.y}`}
                        stroke={color}
                        strokeWidth={1 / zoom}
                        strokeDasharray="3 3"
                      />
                      <circle
                        data-rel-handle={i}
                        cx={cp.x}
                        cy={cp.y}
                        r={6 / zoom}
                        fill={theme.background}
                        stroke={color}
                        strokeWidth={2 / zoom}
                        style={{ cursor: "move" }}
                        aria-label={`Curve handle ${i + 1}`}
                      />
                    </g>
                  );
                })}
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

export function LinkPreview({
  from,
  to,
  color,
}: {
  from: Box;
  to: { x: number; y: number };
  color: string;
}) {
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  return (
    <path
      d={`M${x},${y} L${to.x},${to.y}`}
      stroke={color}
      strokeWidth={2}
      strokeDasharray="6 4"
      fill="none"
      pointerEvents="none"
    />
  );
}
