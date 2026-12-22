/** The extras drawn inside a topic: markers, indicator icons, labels, image, equation. */
import { MarkerGlyph } from "@/icons/MarkerGlyph";
import { markerById } from "@/icons/markerDefs";
import type { ContentLayout } from "@/layout/types";
import { FONT_FAMILY } from "@/layout/measure";
import { openCommentCount, type IndicatorKind } from "@/store/contentOps";
import type { Topic } from "@/types/sheet";

const INDICATOR_LABELS: Record<IndicatorKind, string> = {
  notes: "Notes",
  link: "Link",
  attachment: "Attachments",
  comments: "Comments",
  task: "Task",
};

function indicatorTitle(kind: IndicatorKind, topic: Topic): string {
  switch (kind) {
    case "link":
      return topic.hyperlink?.kind === "url"
        ? `Open ${topic.hyperlink.target}`
        : topic.hyperlink?.kind === "topic"
          ? "Go to linked topic"
          : topic.hyperlink?.kind === "sheet"
            ? "Open linked sheet"
            : "Open linked map";
    case "attachment":
      return `${topic.attachments.length} attachment${topic.attachments.length === 1 ? "" : "s"}`;
    case "comments": {
      const open = openCommentCount(topic.comments);
      const done = topic.comments.length - open;
      const openText = `${open} comment${open === 1 ? "" : "s"}`;
      return done ? `${openText}, ${done} resolved` : openText;
    }
    case "task": {
      const t = topic.task;
      if (!t) return "Task";
      const bits = [t.done ? "Done" : `${t.progress ?? 0}% done`];
      if (t.due) bits.push(`due ${t.due}`);
      if (t.assignee) bits.push(t.assignee);
      return `Task: ${bits.join(", ")}`;
    }
    default:
      return "Notes (hover to preview, click to edit)";
  }
}

/** Small original glyphs on a 14×14 grid, stroked in the topic's text colour. */
function IndicatorGlyph({
  kind,
  topic,
  color,
}: {
  kind: IndicatorKind;
  topic: Topic;
  color: string;
}) {
  const stroke = {
    stroke: color,
    strokeWidth: 1.4,
    fill: "none",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (kind) {
    case "notes":
      return (
        <>
          <path d="M3,1.5 H9 L11.5,4 V12.5 H3 Z" {...stroke} />
          <path d="M5,6 H9.5 M5,8.3 H9.5 M5,10.6 H8" {...stroke} />
        </>
      );
    case "link":
      return (
        <>
          <path d="M6,8 L8,6" {...stroke} />
          <path d="M5.2,6.4 L3.6,8 A2.2,2.2 0 0 0 6.7,11.1 L8.3,9.5" {...stroke} />
          <path d="M8.8,7.6 L10.4,6 A2.2,2.2 0 0 0 7.3,2.9 L5.7,4.5" {...stroke} />
        </>
      );
    case "attachment":
      return (
        <path
          d="M10.5,6.5 L6.4,10.6 A2.3,2.3 0 0 1 3.2,7.4 L8,2.6 A1.6,1.6 0 0 1 10.3,4.9 L5.6,9.6 A0.8,0.8 0 0 1 4.5,8.5 L8.4,4.6"
          {...stroke}
        />
      );
    case "comments":
      return (
        <>
          <path d="M2,3 H12 V9.8 H6.5 L3.8,12 V9.8 H2 Z" {...stroke} />
          {openCommentCount(topic.comments) > 1 && (
            <text
              x={7}
              y={8.4}
              textAnchor="middle"
              fontSize={5.5}
              fontWeight={700}
              fill={color}
              fontFamily={FONT_FAMILY}
            >
              {openCommentCount(topic.comments) > 9 ? "9+" : openCommentCount(topic.comments)}
            </text>
          )}
        </>
      );
    case "task": {
      const done = topic.task?.done;
      const pct = topic.task?.progress ?? 0;
      return (
        <>
          <rect x={1.8} y={1.8} width={10.4} height={10.4} rx={2.4} {...stroke} />
          {done ? (
            <path d="M4.3,7.2 L6.2,9.1 L9.8,5" {...stroke} strokeWidth={1.7} />
          ) : (
            <rect
              x={3.8}
              y={9.2}
              width={Math.max(0.01, (6.4 * pct) / 100)}
              height={1.6}
              rx={0.8}
              fill={color}
            />
          )}
        </>
      );
    }
  }
}

interface Props {
  topic: Topic;
  content: ContentLayout;
  textColor: string;
  fontSize: number;
  selected: boolean;
  selectionColor: string;
}

export function TopicContent({
  topic,
  content,
  textColor,
  fontSize,
  selected,
  selectionColor,
}: Props) {
  const { image, equation } = content;
  return (
    <>
      {content.markers.map((m) => (
        <g key={m.id} data-marker={m.id} style={{ cursor: "pointer" }}>
          <title>{markerById(m.id)?.label ?? m.id}</title>
          <MarkerGlyph id={m.id} size={m.width} x={m.x} y={m.y} />
        </g>
      ))}
      {content.indicators.map((ind) => (
        <g
          key={ind.kind}
          data-indicator={ind.kind}
          transform={`translate(${ind.x},${ind.y})`}
          role="button"
          aria-label={INDICATOR_LABELS[ind.kind]}
          style={{ cursor: "pointer" }}
        >
          <title>{indicatorTitle(ind.kind, topic)}</title>
          <rect width={ind.width} height={ind.height} fill="transparent" />
          <IndicatorGlyph kind={ind.kind} topic={topic} color={textColor} />
        </g>
      ))}
      {content.labels.map((l, i) => (
        <g key={`${l.text}-${i}`} transform={`translate(${l.x},${l.y})`} pointerEvents="none">
          <rect
            width={l.width}
            height={l.height}
            rx={l.height / 2}
            fill={textColor}
            fillOpacity={0.12}
          />
          <text
            x={l.width / 2}
            y={l.height / 2 + 3.8}
            textAnchor="middle"
            fontSize={11}
            fontWeight={500}
            fill={textColor}
            fontFamily={FONT_FAMILY}
          >
            {l.text}
          </text>
        </g>
      ))}
      {image && topic.image && (
        <>
          <image
            href={topic.image.src}
            x={image.x}
            y={image.y}
            width={image.width}
            height={image.height}
            preserveAspectRatio="xMidYMid meet"
            pointerEvents="none"
          />
          {selected && (
            <rect
              data-image-resize={topic.id}
              x={image.x + image.width - 5}
              y={image.y + image.height - 5}
              width={10}
              height={10}
              rx={2}
              fill="#fff"
              stroke={selectionColor}
              strokeWidth={1.5}
              style={{ cursor: "nwse-resize" }}
            >
              <title>Drag to resize the image</title>
            </rect>
          )}
        </>
      )}
      {equation &&
        (equation.error ? (
          <text
            x={equation.x + equation.width / 2}
            y={equation.y + equation.height / 2 + 4}
            textAnchor="middle"
            fontSize={12}
            fill="#e5484d"
            fontFamily={FONT_FAMILY}
            pointerEvents="none"
          >
            <title>{equation.error}</title>
            LaTeX error
          </text>
        ) : (
          <foreignObject
            x={equation.x}
            y={equation.y}
            width={equation.width}
            height={equation.height}
            pointerEvents="none"
          >
            <div
              className="mf-equation"
              style={{ fontSize, color: textColor }}
              // KaTeX output with trust disabled: no links, scripts or raw HTML.
              dangerouslySetInnerHTML={{ __html: equation.html }}
            />
          </foreignObject>
        ))}
    </>
  );
}
