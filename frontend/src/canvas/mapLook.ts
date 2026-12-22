/** Everything theme-related the canvas needs for one sheet, derived once per change. */
import type { Connector, LayoutOptions, MeasureFn } from "@/layout/types";
import {
  branchColors,
  canvasLook,
  layoutOptionsFor,
  measuredTopic,
  resolveStyle,
  type CanvasLook,
  type ResolvedStyle,
} from "@/themes/resolve";
import type { ThemeMode } from "@/themes/themes";
import { mix, readableText } from "@/themes/color";
import { fieldChips, withChips } from "@/store/fieldOps";
import type { SheetContent } from "@/types/sheet";

export interface MapLook extends CanvasLook {
  options: LayoutOptions;
  measure: MeasureFn;
  branches: Map<string, string>;
  /** Resolved style for a topic at a depth (cached per sheet render). */
  styleOf: (id: string, depth: number) => ResolvedStyle | null;
  /** Stroke for a connector. */
  stroke: (c: Connector, depthOf: (id: string) => number) => { color: string; width: number };
}

export function buildMapLook(
  sheet: SheetContent,
  mode: ThemeMode,
  baseMeasure: MeasureFn,
): MapLook {
  const look = canvasLook(sheet, mode);
  const { theme } = look;
  const branches = look.rainbow ? branchColors(sheet, theme.palette) : new Map<string, string>();
  const cache = new Map<string, ResolvedStyle>();
  const callouts = new Set(sheet.callouts.map((c) => c.calloutTopicId));
  const styleOf = (id: string, depth: number) => {
    const hit = cache.get(id);
    if (hit) return hit;
    const topic = sheet.topics[id];
    if (!topic) return null;
    let style = resolveStyle(look, topic, depth, branches.get(id));
    if (callouts.has(id)) {
      // Callout bubbles: the theme's note colour unless the topic sets its own.
      const fill = topic.style.fill ?? theme.ui.callout;
      style = {
        ...style,
        shape: topic.style.shape ?? "rounded",
        fill,
        color: topic.style.color ?? readableText(fill),
        borderColor: topic.style.borderColor ?? mix(fill, "#000000", 0.25),
        borderWidth: topic.style.borderWidth ?? 1,
      };
    }
    cache.set(id, style);
    return style;
  };
  const chips = fieldChips(sheet);
  const options: LayoutOptions = {
    ...layoutOptionsFor(sheet.theme.overrides),
    defaultLineStyle: theme.line.style,
    lineStyleOf: (id) => sheet.topics[id]?.style.lineStyle,
  };
  return {
    ...look,
    options,
    branches,
    styleOf,
    // Callout bubbles are always boxes, whatever shape the theme gives their level.
    measure: (plain, depth) => {
      const topic = withChips(plain, chips.get(plain.id));
      return baseMeasure(
        callouts.has(topic.id)
          ? { ...topic, style: { shape: "rounded", ...topic.style } }
          : measuredTopic(theme, topic, depth),
        depth,
      );
    },
    stroke: (c, depthOf) => {
      if (c.kind !== "branch") {
        const width =
          c.kind === "spine" ? theme.line.width * 2.2 : c.kind === "summary" ? theme.line.width : 1;
        return { color: theme.line.color, width };
      }
      const from = sheet.topics[c.from]?.style;
      const color = from?.lineColor ?? branches.get(c.to) ?? theme.line.color;
      const fromDepth = depthOf(c.from);
      const width = from?.lineWidth ?? theme.line.width * (fromDepth === 0 ? 1.6 : 1);
      return { color, width };
    },
  };
}
