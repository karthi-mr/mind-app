/**
 * Built-in map themes. All original: 8 families, each with a light and a dark version.
 * A theme gives colours and default shapes per level (0 central, 1 main, 2+ sub), the
 * branch line, the background, a rainbow palette and colours for canvas chrome.
 */
import type { LineStyle, TopicShape } from "@/types/sheet";
import { mix, readableText } from "./color";

export type ThemeMode = "light" | "dark";
export type BackgroundPattern = "dots" | "grid" | "none";

export interface LevelStyle {
  shape: TopicShape;
  fill: string;
  border: string;
  text: string;
  borderWidth: number;
}

export interface ThemeDef {
  id: string;
  family: string;
  name: string;
  mode: ThemeMode;
  /** The same family in the other mode. */
  pairId: string;
  fontFamily?: string;
  background: string;
  pattern: BackgroundPattern;
  patternColor: string;
  line: { color: string; width: number; style: LineStyle };
  levels: [LevelStyle, LevelStyle, LevelStyle];
  /** Colours for rainbow branches, one per main topic in turn. */
  palette: string[];
  /** Whether rainbow branches are on by default. */
  rainbow: boolean;
  ui: {
    selection: string;
    dropTarget: string;
    toggleFill: string;
    toggleText: string;
    relationship: string;
    boundary: string;
    callout: string;
  };
}

interface FamilySpec {
  family: string;
  name: string;
  accent: string;
  palette: string[];
  shapes: [TopicShape, TopicShape, TopicShape];
  line: { width: number; style: LineStyle };
  rainbow?: boolean;
  fontFamily?: string;
  pattern?: BackgroundPattern;
  light: { background: string; ink: string; sub: string };
  dark: { background: string; ink: string; sub: string };
}

function build(spec: FamilySpec, mode: ThemeMode): ThemeDef {
  const c = spec[mode];
  const dark = mode === "dark";
  const surface = dark ? mix(c.background, "#ffffff", 0.07) : "#ffffff";
  const main: LevelStyle = {
    shape: spec.shapes[1],
    fill: dark ? mix(c.background, spec.accent, 0.18) : mix("#ffffff", spec.accent, 0.1),
    border: spec.accent,
    text: c.ink,
    borderWidth: 1.5,
  };
  return {
    id: `${spec.family}-${mode}`,
    family: spec.family,
    name: spec.name,
    mode,
    pairId: `${spec.family}-${dark ? "light" : "dark"}`,
    fontFamily: spec.fontFamily,
    background: c.background,
    pattern: spec.pattern ?? "dots",
    patternColor: mix(c.background, c.ink, dark ? 0.12 : 0.1),
    line: { color: mix(c.background, c.sub, 0.75), ...spec.line },
    levels: [
      {
        shape: spec.shapes[0],
        fill: spec.accent,
        border: spec.accent,
        text: readableText(spec.accent),
        borderWidth: 0,
      },
      main,
      {
        shape: spec.shapes[2],
        fill: surface,
        border: mix(c.background, c.sub, 0.45),
        text: c.ink,
        borderWidth: 1,
      },
    ],
    palette: spec.palette,
    rainbow: spec.rainbow ?? false,
    ui: {
      selection: dark ? mix(spec.accent, "#ffffff", 0.2) : spec.accent,
      dropTarget: dark ? "#60a5fa" : "#2563eb",
      toggleFill: surface,
      toggleText: c.sub,
      relationship: dark ? mix(spec.accent, "#ffffff", 0.35) : mix(spec.accent, "#000000", 0.15),
      boundary: spec.accent,
      callout: dark ? mix(c.background, "#fde68a", 0.2) : "#fff7d6",
    },
  };
}

const FAMILIES: FamilySpec[] = [
  {
    family: "aurora",
    name: "Aurora",
    accent: "#f0641e",
    palette: ["#f0641e", "#2a9d8f", "#6d5bd0", "#e9a23b", "#d6457a", "#3a86c8"],
    shapes: ["rounded", "rounded", "rounded"],
    line: { width: 1.6, style: "curved" },
    light: { background: "#f8fafc", ink: "#1e293b", sub: "#64748b" },
    dark: { background: "#0b1120", ink: "#f1f5f9", sub: "#94a3b8" },
  },
  {
    family: "tide",
    name: "Tide",
    accent: "#1f6fb2",
    palette: ["#1f6fb2", "#0e9aa7", "#3fb68b", "#5c7cfa", "#0b4f8a", "#7fb8e6"],
    shapes: ["capsule", "capsule", "underline"],
    line: { width: 1.8, style: "curved" },
    rainbow: true,
    light: { background: "#f3f8fc", ink: "#0f2a44", sub: "#5b7690" },
    dark: { background: "#071a2b", ink: "#e3f1fb", sub: "#86a7c2" },
  },
  {
    family: "grove",
    name: "Grove",
    accent: "#2f7d4f",
    palette: ["#2f7d4f", "#8a9a2b", "#c4782e", "#5b8c85", "#a2553a", "#5f6f3a"],
    shapes: ["ellipse", "rounded", "rounded"],
    line: { width: 2.2, style: "tapered" },
    rainbow: true,
    light: { background: "#f5f8f1", ink: "#1f2d1f", sub: "#6b7a65" },
    dark: { background: "#0e1710", ink: "#e5efe2", sub: "#8fa38a" },
  },
  {
    family: "ember",
    name: "Ember",
    accent: "#c0392b",
    palette: ["#c0392b", "#e67e22", "#d4ac0d", "#8e44ad", "#16a085", "#7f8c8d"],
    shapes: ["rect", "rect", "underline"],
    line: { width: 1.6, style: "elbow" },
    light: { background: "#fdf6f3", ink: "#2b1612", sub: "#8a6a62" },
    dark: { background: "#1a0d0b", ink: "#f8e9e5", sub: "#b39189" },
  },
  {
    family: "slate",
    name: "Slate",
    accent: "#334155",
    palette: ["#334155", "#475569", "#64748b", "#1e293b", "#0f766e", "#7c3aed"],
    shapes: ["rect", "rect", "none"],
    line: { width: 1.4, style: "straight" },
    pattern: "grid",
    light: { background: "#ffffff", ink: "#0f172a", sub: "#64748b" },
    dark: { background: "#111318", ink: "#e2e8f0", sub: "#8b95a5" },
  },
  {
    family: "orchid",
    name: "Orchid",
    accent: "#9b4dca",
    palette: ["#9b4dca", "#e05297", "#4c6ef5", "#12b886", "#f59f00", "#e8590c"],
    shapes: ["capsule", "rounded", "capsule"],
    line: { width: 1.8, style: "curved" },
    rainbow: true,
    light: { background: "#fbf7fd", ink: "#2a1836", sub: "#7d6a8a" },
    dark: { background: "#150c1c", ink: "#f3e9f8", sub: "#a691b4" },
  },
  {
    family: "citrus",
    name: "Citrus",
    accent: "#e0a100",
    palette: ["#e0a100", "#7cb518", "#f2542d", "#0ead69", "#ff9f1c", "#3d5a80"],
    shapes: ["diamond", "rounded", "rounded"],
    line: { width: 2, style: "curved" },
    rainbow: true,
    pattern: "none",
    light: { background: "#fffdf4", ink: "#2d2a14", sub: "#857e5a" },
    dark: { background: "#17150a", ink: "#f8f4de", sub: "#aaa37c" },
  },
  {
    family: "paper",
    name: "Paper",
    accent: "#5c4b3b",
    palette: ["#5c4b3b", "#8b5e3c", "#3f6e6a", "#7a4d68", "#4a5d7e", "#7f7347"],
    shapes: ["underline", "underline", "none"],
    line: { width: 1.3, style: "curved" },
    fontFamily: 'Georgia, "Times New Roman", serif',
    pattern: "grid",
    light: { background: "#f7f1e3", ink: "#2f261d", sub: "#8a7b68" },
    dark: { background: "#1b1814", ink: "#efe6d6", sub: "#a39580" },
  },
];

export const THEMES: ThemeDef[] = FAMILIES.flatMap((f) => [build(f, "light"), build(f, "dark")]);

export const DEFAULT_THEME_ID = "aurora-light";

const byId = new Map(THEMES.map((t) => [t.id, t]));

export function themeById(id: string): ThemeDef {
  return byId.get(id) ?? (byId.get(DEFAULT_THEME_ID) as ThemeDef);
}

/** One entry per family, for the picker. */
export const THEME_FAMILIES = FAMILIES.map((f) => ({ family: f.family, name: f.name }));
