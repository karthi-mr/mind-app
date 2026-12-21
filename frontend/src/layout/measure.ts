/** Text measurement with an offscreen canvas, cached by (text, font, wrap width). */
import { indicatorsOf } from "@/store/contentOps";
import type { Topic } from "@/types/sheet";
import { approxEquationSize, type EquationMeasureFn } from "./equation";
import type { Box, ContentLayout, MeasureFn, TopicMeasure } from "./types";

export interface LevelMetrics {
  fontSize: number;
  fontWeight: number;
  padX: number;
  padY: number;
  maxWidth: number;
  minWidth: number;
}

/** Size defaults per depth (0 = central topic, 1 = main topics, 2+ = subtopics). */
export const LEVEL_METRICS: readonly LevelMetrics[] = [
  { fontSize: 20, fontWeight: 700, padX: 24, padY: 14, maxWidth: 320, minWidth: 60 },
  { fontSize: 16, fontWeight: 600, padX: 16, padY: 9, maxWidth: 260, minWidth: 40 },
  { fontSize: 14, fontWeight: 400, padX: 10, padY: 5, maxWidth: 240, minWidth: 24 },
];

export const FONT_FAMILY = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
export const LINE_HEIGHT = 1.3;

export function levelMetrics(depth: number): LevelMetrics {
  return LEVEL_METRICS[Math.min(depth, LEVEL_METRICS.length - 1)] as LevelMetrics;
}

export type TextWidthFn = (text: string, font: string) => number;

function createCanvasWidth(): TextWidthFn | null {
  if (typeof document === "undefined" || navigator.userAgent.includes("jsdom")) return null;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  return (text, font) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
}

/** Deterministic approximation used in tests and when canvas is unavailable. */
export const approxTextWidth: TextWidthFn = (text, font) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 14);
  return text.length * size * 0.56;
};

/** Greedy word wrap; words longer than the width are broken by character. */
export function wrapText(text: string, maxWidth: number, width: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const token of paragraph.split(/(\s+)/)) {
      if (!token) continue;
      if (width(line + token) <= maxWidth) {
        line += token;
        continue;
      }
      if (/^\s+$/.test(token)) {
        // Whitespace that overflows ends the line.
        lines.push(line.trimEnd());
        line = "";
        continue;
      }
      if (line.trim()) {
        lines.push(line.trimEnd());
        line = "";
      }
      if (width(token) <= maxWidth) {
        line = token;
        continue;
      }
      for (const ch of token) {
        if (line && width(line + ch) > maxWidth) {
          lines.push(line);
          line = "";
        }
        line += ch;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** Sizes of the small things around the text. */
export const CONTENT_METRICS = {
  gap: 6,
  iconGap: 3,
  indicatorSize: 14,
  labelFontSize: 11,
  labelHeight: 18,
  labelPadX: 7,
  labelGap: 4,
  labelMaxRow: 260,
  imageGap: 8,
} as const;

export const markerSize = (fontSize: number) =>
  Math.round(Math.min(24, Math.max(16, fontSize * 1.1)));

const rowWidth = (count: number, size: number, gap: number) =>
  count === 0 ? 0 : count * size + (count - 1) * gap;

/** Flow labels into rows no wider than maxWidth; returns positions relative to (0, 0). */
function flowLabels(
  labels: string[],
  maxWidth: number,
  width: (s: string) => number,
): { items: (Box & { text: string })[]; width: number; height: number } {
  const c = CONTENT_METRICS;
  const items: (Box & { text: string })[] = [];
  let x = 0;
  let y = 0;
  let widest = 0;
  for (const text of labels) {
    const w = Math.ceil(width(text)) + c.labelPadX * 2;
    if (x > 0 && x + w > maxWidth) {
      x = 0;
      y += c.labelHeight + c.labelGap;
    }
    items.push({ text, x, y, width: w, height: c.labelHeight });
    x += w + c.labelGap;
    widest = Math.max(widest, x - c.labelGap);
  }
  return { items, width: widest, height: labels.length ? y + c.labelHeight : 0 };
}

const shift = <T extends Box>(b: T, dx: number, dy: number): T => ({
  ...b,
  x: b.x + dx,
  y: b.y + dy,
});

function contentKey(t: Topic): string {
  const img = t.image ? `${t.image.width}x${t.image.height}${t.image.placement}` : "";
  return [
    t.markers.join(","),
    indicatorsOf(t).join(","),
    t.labels.join("\u0001"),
    img,
    t.equation ?? "",
  ].join("|");
}

/** Outer size for a shape whose content box is w × h. */
export function shapeSize(shape: string, w: number, h: number): [number, number] {
  switch (shape) {
    case "ellipse":
      return [Math.ceil(w * 1.22 + 8), Math.ceil(h * 1.4)];
    case "diamond":
      return [Math.ceil(w * 1.6 + 8), Math.ceil(h * 2.1)];
    case "capsule":
      return [Math.ceil(w + h * 0.5), h];
    default:
      return [w, h];
  }
}

export function createMeasurer(
  textWidth: TextWidthFn | null = createCanvasWidth(),
  equationSize: EquationMeasureFn = approxEquationSize,
): MeasureFn {
  const widthFn = textWidth ?? approxTextWidth;
  const cache = new Map<string, TopicMeasure>();
  const c = CONTENT_METRICS;
  const labelFont = `500 ${c.labelFontSize}px ${FONT_FAMILY}`;

  return (topic: Topic, depth: number): TopicMeasure => {
    const m = levelMetrics(depth);
    const s = topic.style;
    const fontSize = s.fontSize ?? m.fontSize;
    const fontWeight = s.fontWeight ?? m.fontWeight;
    const padding = s.padding;
    const padX = padding ?? m.padX;
    const padY = padding !== undefined ? padding * 0.6 : m.padY;
    const wrapWidth = s.width ?? m.maxWidth;
    const font = `${s.italic ? "italic " : ""}${fontWeight} ${fontSize}px ${s.fontFamily ?? FONT_FAMILY}`;
    const shape = s.shape ?? "rounded";
    const key = `${font}|${shape}|${wrapWidth}|${padX}|${padY}|${m.minWidth}|${topic.title}|${contentKey(topic)}`;

    const hit = cache.get(key);
    if (hit) return hit;

    // Text block.
    const measureLine = (line: string) => widthFn(line, font);
    const lines = wrapText(topic.title || " ", wrapWidth, measureLine);
    const lineHeight = Math.round(fontSize * LINE_HEIGHT);
    const textW = Math.ceil(s.width ?? Math.max(m.minWidth, ...lines.map(measureLine)));
    const textH = lines.length * lineHeight;

    // Row: [markers] text [indicators], vertically centred.
    const ms = markerSize(fontSize);
    const kinds = indicatorsOf(topic);
    const markersW = rowWidth(topic.markers.length, ms, c.iconGap);
    const indW = rowWidth(kinds.length, c.indicatorSize, c.iconGap);
    const rowW = markersW + (markersW ? c.gap : 0) + textW + (indW ? c.gap : 0) + indW;
    const rowH = Math.max(textH, markersW ? ms : 0, indW ? c.indicatorSize : 0);

    // Equation under the row.
    const eq = topic.equation ? equationSize(topic.equation, fontSize) : null;
    const eqW = eq ? Math.max(eq.width, eq.error ? 120 : 0) : 0;
    const eqH = eq ? Math.max(eq.height, eq.error ? lineHeight : 0) : 0;
    const mainW = Math.max(rowW, eqW);
    const mainH = rowH + (eq ? c.gap + eqH : 0);

    // Image beside or above/below the main block.
    const img = topic.image;
    const side = img && (img.placement === "left" || img.placement === "right");
    const innerW0 = !img
      ? mainW
      : side
        ? mainW + c.imageGap + img.width
        : Math.max(mainW, img.width);
    const innerH0 = !img
      ? mainH
      : side
        ? Math.max(mainH, img.height)
        : mainH + c.imageGap + img.height;

    // Labels flow under everything.
    const flowed = flowLabels(topic.labels, Math.max(innerW0, c.labelMaxRow), (t) =>
      widthFn(t, labelFont),
    );
    const innerW = Math.max(innerW0, flowed.width);
    const labelsTop = innerH0 + (flowed.height ? c.gap : 0);
    const innerH = labelsTop + flowed.height;

    // Place the main block and image inside the inner area.
    let mainX = (innerW - mainW) / 2;
    let mainY = 0;
    let image: Box | null = null;
    if (img) {
      if (img.placement === "top") {
        image = { x: (innerW - img.width) / 2, y: 0, width: img.width, height: img.height };
        mainY = img.height + c.imageGap;
      } else if (img.placement === "bottom") {
        image = {
          x: (innerW - img.width) / 2,
          y: mainH + c.imageGap,
          width: img.width,
          height: img.height,
        };
      } else {
        const blockX = (innerW - innerW0) / 2;
        const imgLeft = img.placement === "left";
        image = {
          x: blockX + (imgLeft ? 0 : mainW + c.imageGap),
          y: (innerH0 - img.height) / 2,
          width: img.width,
          height: img.height,
        };
        mainX = blockX + (imgLeft ? img.width + c.imageGap : 0);
        mainY = (innerH0 - mainH) / 2;
      }
    }

    const rowX = mainX + (mainW - rowW) / 2;
    const textX = rowX + markersW + (markersW ? c.gap : 0);
    const markers = topic.markers.map((id, i) => ({
      id,
      x: rowX + i * (ms + c.iconGap),
      y: mainY + (rowH - ms) / 2,
      width: ms,
      height: ms,
    }));
    const indX = textX + textW + c.gap;
    const indicators = kinds.map((kind, i) => ({
      kind,
      x: indX + i * (c.indicatorSize + c.iconGap),
      y: mainY + (rowH - c.indicatorSize) / 2,
      width: c.indicatorSize,
      height: c.indicatorSize,
    }));
    const equation = eq
      ? {
          html: eq.html,
          error: eq.error,
          x: mainX + (mainW - eqW) / 2,
          y: mainY + rowH + c.gap,
          width: eqW,
          height: eqH,
        }
      : null;
    const labelsX = (innerW - flowed.width) / 2;

    // Round and pointed shapes need room around the content so it stays inside the outline.
    const baseW = Math.ceil(innerW) + padX * 2;
    const baseH = Math.ceil(innerH) + padY * 2;
    const [width, height] = shapeSize(shape, baseW, baseH);
    const ox = padX + (width - baseW) / 2;
    const oy = padY + (height - baseH) / 2;

    const content: ContentLayout = {
      text: shift({ x: textX, y: mainY + (rowH - textH) / 2, width: textW, height: textH }, ox, oy),
      markers: markers.map((b) => shift(b, ox, oy)),
      indicators: indicators.map((b) => shift(b, ox, oy)),
      labels: flowed.items.map((b) => shift(b, ox + labelsX, oy + labelsTop)),
      image: image && shift(image, ox, oy),
      equation: equation && shift(equation, ox, oy),
    };

    const result: TopicMeasure = {
      lines,
      fontSize,
      fontWeight,
      lineHeight,
      padX,
      padY,
      width,
      height,
      content,
    };
    cache.set(key, result);
    return result;
  };
}
