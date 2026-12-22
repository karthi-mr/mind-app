/**
 * Draws a laid-out sheet: background, boundaries, branch lines, topics and relationships.
 * Pure rendering with no pointer handling, shared by the editor canvas and presentation mode
 * (and later the read-only viewer). Overlays go in `children`, inside the zoomed group.
 */
import type { ReactNode } from "react";
import type { ItemRef } from "@/store/documentStore";
import { subtreeIds } from "@/store/topicOps";
import type { LayoutResult } from "@/layout/types";
import type { ResolvedStyle } from "@/themes/resolve";
import type { SheetContent } from "@/types/sheet";
import type { Viewport } from "./canvasStore";
import { BoundaryLayer, RelationshipLayer } from "./ExtrasLayer";
import type { MapLook } from "./mapLook";
import { TopicNode } from "./TopicNode";

export type Highlight = "match" | "current";

export interface MapSceneProps {
  sheet: SheetContent;
  result: LayoutResult;
  look: MapLook;
  viewport: Viewport;
  /** Topics to draw (culling); defaults to all. */
  visible?: Set<string>;
  dimmed?: Set<string>;
  selected?: Set<string>;
  highlights?: Map<string, Highlight>;
  editingId?: string | null;
  item?: ItemRef | null;
  /** Hide collapse toggles and selection (presentation). */
  readOnly?: boolean;
  children?: ReactNode;
}

const NONE = new Set<string>();

export function MapScene({
  sheet,
  result,
  look,
  viewport,
  visible,
  dimmed = NONE,
  selected = NONE,
  highlights,
  editingId = null,
  item = null,
  readOnly = false,
  children,
}: MapSceneProps) {
  const ui = look.theme.ui;
  const shown = visible ?? new Set(result.boxes.keys());
  const grid = 24 * viewport.k;
  const faded = (id: string) => dimmed.has(id);
  return (
    <>
      <defs>
        <pattern
          id="mf-dots"
          width={grid}
          height={grid}
          x={viewport.x % grid}
          y={viewport.y % grid}
          patternUnits="userSpaceOnUse"
        >
          {look.pattern === "grid" ? (
            <path d={`M${grid},0 H0 V${grid}`} fill="none" stroke={look.theme.patternColor} />
          ) : look.pattern === "lines" ? (
            <path d={`M0,${grid - 0.5} H${grid}`} fill="none" stroke={look.theme.patternColor} />
          ) : look.pattern === "cross" ? (
            <path
              d={`M${grid / 2 - 3},${grid / 2} h6 M${grid / 2},${grid / 2 - 3} v6`}
              fill="none"
              stroke={look.theme.patternColor}
              strokeWidth={1.2}
            />
          ) : (
            <circle cx={1} cy={1} r={1} fill={look.theme.patternColor} />
          )}
        </pattern>
      </defs>
      {look.pattern !== "none" && (
        <rect width="100%" height="100%" fill="url(#mf-dots)" data-pattern={look.pattern} />
      )}
      <g transform={`translate(${viewport.x},${viewport.y}) scale(${viewport.k})`}>
        <BoundaryLayer
          geoms={result.boundaries}
          boundaries={sheet.boundaries}
          theme={look.theme}
          selectedId={item?.kind === "boundary" ? item.id : null}
        />
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {result.connectors.map((c) => {
            if (c.kind === "branch" && !shown.has(c.from) && !shown.has(c.to)) return null;
            const { color, width } =
              c.kind === "callout"
                ? { color: look.styleOf(c.to, 2)?.fill ?? ui.callout, width: 1 }
                : look.stroke(c, (id) => result.depths.get(id) ?? 2);
            const dim = c.kind === "branch" || c.kind === "summary" || c.kind === "callout";
            return (
              <path
                key={c.id}
                d={c.path}
                data-connector={c.kind}
                stroke={c.filled ? "none" : color}
                fill={c.filled ? color : "none"}
                strokeWidth={width}
                opacity={dim && faded(c.to) ? 0.25 : 1}
              />
            );
          })}
        </g>
        {/* The editor's canvas is the tree; a read-only drawing (shared link, preview) has none. */}
        <g role={readOnly ? "tree" : undefined} aria-label={readOnly ? "Map topics" : undefined}>
          {[...shown].map((id) => {
            const topic = sheet.topics[id];
            const box = result.boxes.get(id);
            const m = result.measures.get(id);
            if (!topic || !box || !m) return null;
            const depth = result.depths.get(id) ?? 2;
            const hl = highlights?.get(id);
            return (
              <g key={id}>
                {hl && (
                  <rect
                    x={box.x - 7}
                    y={box.y - 7}
                    width={box.width + 14}
                    height={box.height + 14}
                    rx={12}
                    fill="#facc15"
                    fillOpacity={hl === "current" ? 0.55 : 0.28}
                    stroke={hl === "current" ? "#eab308" : "none"}
                    strokeWidth={2}
                    data-highlight={hl}
                    pointerEvents="none"
                  />
                )}
                <TopicNode
                  id={id}
                  topic={topic}
                  title={topic.title}
                  box={box}
                  measure={m}
                  depth={depth}
                  direction={result.directions.get(id)}
                  look={look.styleOf(id, depth) as ResolvedStyle}
                  selected={!readOnly && selected.has(id)}
                  selectionColor={ui.selection}
                  editing={editingId === id}
                  dimmed={faded(id)}
                  childCount={readOnly ? 0 : topic.children.length}
                  collapsed={topic.collapsed}
                  hiddenCount={topic.collapsed ? subtreeIds(sheet, id).length - 1 : 0}
                  toggleFill={ui.toggleFill}
                  toggleText={ui.toggleText}
                />
              </g>
            );
          })}
        </g>
        <RelationshipLayer
          geoms={result.relationships}
          relationships={sheet.relationships}
          theme={look.theme}
          selectedId={!readOnly && item?.kind === "relationship" ? item.id : null}
          zoom={viewport.k}
        />
        {children}
      </g>
    </>
  );
}
