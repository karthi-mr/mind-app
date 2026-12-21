import { memo } from "react";
import type { Box, Direction, TopicMeasure } from "@/layout/types";
import { FONT_FAMILY } from "@/layout/measure";
import type { ResolvedStyle } from "@/themes/resolve";
import type { Topic } from "@/types/sheet";
import { dashArray, shapePath } from "./shapes";
import { TopicContent } from "./TopicContent";

export interface TopicNodeProps {
  id: string;
  topic: Topic;
  title: string;
  box: Box;
  measure: TopicMeasure;
  depth: number;
  direction: Direction | undefined;
  look: ResolvedStyle;
  selected: boolean;
  selectionColor: string;
  editing: boolean;
  dimmed: boolean;
  childCount: number;
  collapsed: boolean;
  hiddenCount: number;
  toggleFill: string;
  toggleText: string;
}

/** One topic. Pointer handling is delegated to the canvas via data attributes. */
export const TopicNode = memo(function TopicNode(p: TopicNodeProps) {
  const { box, measure: m, look } = p;
  const textColor = look.color;
  const border = look.borderColor;
  const borderWidth = look.borderWidth;
  const anchor =
    look.textAlign === "left" ? "start" : look.textAlign === "right" ? "end" : "middle";
  const outlined = look.shape !== "underline" && look.shape !== "none";
  const tb = m.content.text;
  const textX =
    anchor === "start" ? tb.x : anchor === "end" ? tb.x + tb.width : tb.x + tb.width / 2;
  const firstBaseline = tb.y + m.lineHeight / 2 + m.fontSize * 0.36;
  const showToggle = p.childCount > 0 && p.depth > 0;
  // The collapse toggle sits on the side the children grow from.
  const toggleX =
    p.direction === "left"
      ? -10
      : p.direction === "up" || p.direction === "down"
        ? box.width / 2
        : box.width + 10;
  const toggleY =
    p.direction === "up" ? -10 : p.direction === "down" ? box.height + 10 : box.height / 2;

  return (
    <g
      className="mf-topic"
      data-topic-id={p.id}
      transform={`translate(${box.x},${box.y})`}
      opacity={p.dimmed ? 0.35 : 1}
      role="treeitem"
      aria-label={p.title || "Empty topic"}
      aria-selected={p.selected}
      aria-expanded={p.childCount > 0 ? !p.collapsed : undefined}
      aria-level={p.depth + 1}
    >
      {p.selected && (
        <path
          d={shapePath(outlined ? look.shape : "rounded", box.width, box.height, 4)}
          fill="none"
          stroke={p.selectionColor}
          strokeWidth={2.5}
        />
      )}
      <path
        d={shapePath(look.shape, box.width, box.height)}
        fill={outlined ? look.fill : "transparent"}
        stroke={outlined && borderWidth > 0 ? border : "none"}
        strokeWidth={borderWidth}
        strokeDasharray={dashArray(look.borderDash, borderWidth)}
        strokeLinecap="round"
        data-shape={look.shape}
        style={{ cursor: "default" }}
      />
      {look.shape === "underline" && (
        <path
          d={`M0,${box.height} H${box.width}`}
          stroke={look.lineColor}
          strokeWidth={Math.max(1.5, look.lineWidth)}
          strokeDasharray={dashArray(look.borderDash, look.lineWidth)}
          strokeLinecap="round"
        />
      )}
      {!p.editing && (
        <text
          x={textX}
          y={firstBaseline}
          textAnchor={anchor}
          fill={textColor}
          fontSize={m.fontSize}
          fontWeight={m.fontWeight}
          fontStyle={look.italic ? "italic" : undefined}
          fontFamily={look.fontFamily ?? FONT_FAMILY}
          pointerEvents="none"
        >
          {m.lines.map((line, i) => (
            <tspan key={i} x={textX} dy={i === 0 ? 0 : m.lineHeight}>
              {line || " "}
            </tspan>
          ))}
        </text>
      )}
      <TopicContent
        topic={p.topic}
        content={m.content}
        textColor={textColor}
        fontSize={m.fontSize}
        selected={p.selected && !p.editing}
        selectionColor={p.selectionColor}
      />
      {showToggle && (
        <g
          className="mf-toggle"
          data-toggle-id={p.id}
          data-visible={p.collapsed || p.selected}
          transform={`translate(${toggleX},${toggleY})`}
          role="button"
          aria-label={p.collapsed ? `Expand (${p.hiddenCount} hidden)` : "Collapse"}
          style={{ cursor: "pointer" }}
        >
          <circle r={p.collapsed ? 9 : 7} fill={p.toggleFill} stroke={border} strokeWidth={1.2} />
          {p.collapsed ? (
            <text
              textAnchor="middle"
              y={3.5}
              fontSize={p.hiddenCount > 99 ? 7 : 9}
              fontWeight={600}
              fill={p.toggleText}
              fontFamily={FONT_FAMILY}
              pointerEvents="none"
            >
              {p.hiddenCount > 999 ? "999+" : p.hiddenCount}
            </text>
          ) : (
            <path d="M-3.5,0 H3.5" stroke={p.toggleText} strokeWidth={1.6} pointerEvents="none" />
          )}
        </g>
      )}
    </g>
  );
});
