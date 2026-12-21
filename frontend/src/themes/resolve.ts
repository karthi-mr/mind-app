/**
 * Turns a theme + a topic's own sparse style into the style actually drawn.
 * Precedence: the topic's own style > rainbow branch colour > the theme's level style.
 */
import { DEFAULT_LAYOUT_OPTIONS, type LayoutOptions } from "@/layout/types";
import type { DashStyle, SheetContent, ThemeOverrides, Topic, TopicShape } from "@/types/sheet";
import { mix, readableText } from "./color";
import { themeById, type BackgroundPattern, type ThemeDef, type ThemeMode } from "./themes";

export interface ResolvedStyle {
  shape: TopicShape;
  fill: string;
  borderColor: string;
  borderWidth: number;
  borderDash: DashStyle;
  color: string;
  fontFamily: string | undefined;
  italic: boolean;
  textAlign: "left" | "center" | "right";
  lineColor: string;
  lineWidth: number;
}

/** The theme to draw with: the chosen one, or its pair to match the app's light/dark mode. */
export function activeTheme(sheet: Pick<SheetContent, "theme">, appMode: ThemeMode): ThemeDef {
  const base = themeById(sheet.theme.id);
  const mode = sheet.theme.overrides.mode ?? "auto";
  const want = mode === "auto" ? appMode : mode;
  return base.mode === want ? base : themeById(base.pairId);
}

export interface CanvasLook {
  theme: ThemeDef;
  background: string;
  pattern: BackgroundPattern;
  rainbow: boolean;
}

export function canvasLook(sheet: Pick<SheetContent, "theme">, appMode: ThemeMode): CanvasLook {
  const theme = activeTheme(sheet, appMode);
  const o = sheet.theme.overrides;
  return {
    theme,
    background: o.background ?? theme.background,
    pattern: o.pattern ?? theme.pattern,
    rainbow: o.rainbow ?? theme.rainbow,
  };
}

/**
 * Colour of each main branch (the main topic and everything under it). A main topic's own
 * line colour, if set, colours its branch; otherwise colours come from the palette in turn.
 */
export function branchColors(sheet: SheetContent, palette: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const root = sheet.topics[sheet.rootTopicId];
  if (!root || palette.length === 0) return out;
  const paint = (id: string, color: string) => {
    out.set(id, color);
    for (const c of sheet.topics[id]?.children ?? []) paint(c, color);
  };
  root.children.forEach((id, i) => {
    paint(id, sheet.topics[id]?.style.lineColor ?? (palette[i % palette.length] as string));
  });
  return out;
}

export function resolveStyle(
  look: CanvasLook,
  topic: Topic,
  depth: number,
  branchColor?: string,
): ResolvedStyle {
  const { theme } = look;
  const level = theme.levels[Math.min(depth, 2)] as ThemeDef["levels"][number];
  const dark = theme.mode === "dark";
  let fill = level.fill;
  let border = level.border;
  let text = level.text;
  let lineColor = theme.line.color;
  if (branchColor && depth >= 1) {
    lineColor = branchColor;
    border = branchColor;
    if (depth === 1) {
      if (theme.mainStyle === "solid") fill = branchColor;
      else if (theme.mainStyle === "tint") {
        fill = dark ? mix(look.background, branchColor, 0.3) : mix("#ffffff", branchColor, 0.14);
      }
      text = readableText(fill);
    } else {
      border = mix(level.border, branchColor, 0.55);
    }
  }
  const s = topic.style;
  const finalFill = s.fill ?? fill;
  return {
    shape: s.shape ?? level.shape,
    fill: finalFill,
    borderColor: s.borderColor ?? border,
    borderWidth: s.borderWidth ?? level.borderWidth,
    borderDash: s.borderDash ?? "solid",
    // A custom fill gets readable text unless a text colour is set too.
    color: s.color ?? (s.fill ? readableText(s.fill) : text),
    fontFamily: s.fontFamily ?? theme.fontFamily,
    italic: Boolean(s.italic),
    textAlign: s.textAlign ?? "center",
    lineColor: s.lineColor ?? lineColor,
    lineWidth: s.lineWidth ?? (depth === 0 ? theme.line.width * 1.6 : theme.line.width),
  };
}

/**
 * The topic as the measurer should see it: the theme's shape and font filled in where the
 * topic has none, because both change its size. Colours never reach layout.
 */
export function measuredTopic(theme: ThemeDef, topic: Topic, depth: number): Topic {
  const level = theme.levels[Math.min(depth, 2)] as ThemeDef["levels"][number];
  const s = topic.style;
  if ((s.shape ?? level.shape) === s.shape && (s.fontFamily ?? theme.fontFamily) === s.fontFamily) {
    return topic;
  }
  const style = { ...s, shape: s.shape ?? level.shape };
  if (theme.fontFamily && !s.fontFamily) style.fontFamily = theme.fontFamily;
  return { ...topic, style };
}

export function layoutOptionsFor(o: ThemeOverrides): LayoutOptions {
  const scale = o.compact ? 0.6 : 1;
  const d = DEFAULT_LAYOUT_OPTIONS;
  return {
    siblingGap: (o.siblingGap ?? d.siblingGap) * scale,
    levelGap: (o.levelGap ?? d.levelGap) * scale,
    rootGap: d.rootGap * (o.compact ? 0.7 : 1) * ((o.levelGap ?? d.levelGap) / d.levelGap),
  };
}
