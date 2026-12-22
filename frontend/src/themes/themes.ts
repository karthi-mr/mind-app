/**
 * Built-in map themes. All original: 200 families (16 made by hand here, 84 generated in
 * moreThemes.ts, 100 more in five collections in collections.ts), each light and dark.
 * A theme gives colours and default shapes per level (0 central, 1 main, 2+ sub), the
 * branch line, the background, a rainbow palette and colours for canvas chrome.
 */
import type { LineStyle, TopicShape } from "@/types/sheet";
import { mix, readableText } from "./color";
import { COLLECTION_FAMILIES } from "./collections";
import { MORE_FAMILIES } from "./moreThemes";

export type ThemeMode = "light" | "dark";
export type BackgroundPattern = "dots" | "grid" | "lines" | "cross" | "none";
/** Main-topic look: tinted fill (default), solid colour fill, or outline on the background. */
export type MainStyle = "tint" | "solid" | "outline";
/** Groups shown as filters in the theme picker. */
export type ThemeCategory =
  | "classic"
  | "pastel"
  | "bold"
  | "outline"
  | "minimal"
  | "duotone"
  | "nature"
  | "retro"
  | "vivid"
  | "contrast"
  | "geometric";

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
  /** How main topics take a branch colour: a light tint, a solid fill, or the border only. */
  mainStyle: MainStyle;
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

export interface FamilySpec {
  family: string;
  name: string;
  accent: string;
  /** Accent for the dark version, when the main one is too dark to stand out there. */
  darkAccent?: string;
  palette: string[];
  shapes: [TopicShape, TopicShape, TopicShape];
  line: { width: number; style: LineStyle };
  rainbow?: boolean;
  fontFamily?: string;
  pattern?: BackgroundPattern;
  category?: ThemeCategory;
  /** Central topic filled with the accent (default) or drawn as a thick accent outline. */
  central?: "solid" | "outline";
  mainStyle?: MainStyle;
  /** Main topics' colour when it differs from the accent (two-colour themes). */
  secondary?: string;
  /** Border width of main topics (default 1.5). */
  borderWidth?: number;
  /** Subtopic border width; when set, subtopic borders use the full secondary text colour. */
  subBorderWidth?: number;
  light: { background: string; ink: string; sub: string };
  dark: { background: string; ink: string; sub: string };
}

function build(family: FamilySpec, mode: ThemeMode): ThemeDef {
  const c = family[mode];
  const dark = mode === "dark";
  const spec = dark && family.darkAccent ? { ...family, accent: family.darkAccent } : family;
  const surface = dark ? mix(c.background, "#ffffff", 0.07) : "#ffffff";
  const mainStyle = spec.mainStyle ?? "tint";
  const mainColor = spec.secondary ?? spec.accent;
  const mainFill =
    mainStyle === "solid"
      ? mainColor
      : mainStyle === "outline"
        ? surface
        : dark
          ? mix(c.background, mainColor, 0.18)
          : mix("#ffffff", mainColor, 0.1);
  const main: LevelStyle = {
    shape: spec.shapes[1],
    fill: mainFill,
    border: mainColor,
    text: mainStyle === "solid" ? readableText(mainFill) : c.ink,
    borderWidth: spec.borderWidth ?? (mainStyle === "outline" ? 2 : 1.5),
  };
  const outlinedCentre = spec.central === "outline";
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
        fill: outlinedCentre ? surface : spec.accent,
        border: spec.accent,
        text: outlinedCentre ? c.ink : readableText(spec.accent),
        borderWidth: outlinedCentre ? 3 : 0,
      },
      main,
      {
        shape: spec.shapes[2],
        fill: surface,
        border: spec.subBorderWidth ? c.sub : mix(c.background, c.sub, 0.45),
        text: c.ink,
        borderWidth: spec.subBorderWidth ?? 1,
      },
    ],
    palette: spec.palette,
    rainbow: spec.rainbow ?? false,
    mainStyle,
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

const HAND_MADE: FamilySpec[] = [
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
  {
    family: "lagoon",
    name: "Lagoon",
    accent: "#0f8b8d",
    palette: ["#0f8b8d", "#2ec4b6", "#3d7dd8", "#f4a259", "#5c9e6e", "#8e7dbe"],
    shapes: ["ellipse", "capsule", "rounded"],
    line: { width: 1.8, style: "curved" },
    rainbow: true,
    light: { background: "#f1fafa", ink: "#0d2b2c", sub: "#5a7f80" },
    dark: { background: "#061a1b", ink: "#dff4f3", sub: "#86aeac" },
  },
  {
    family: "sakura",
    name: "Sakura",
    accent: "#d14d72",
    palette: ["#d14d72", "#f08a9c", "#9a6fb0", "#e9a07a", "#6fa38c", "#c76b98"],
    shapes: ["capsule", "capsule", "underline"],
    line: { width: 1.6, style: "curved" },
    pattern: "none",
    light: { background: "#fff6f8", ink: "#3a1a24", sub: "#94707b" },
    dark: { background: "#1c0d12", ink: "#fae8ee", sub: "#b98f9c" },
  },
  {
    family: "dusk",
    name: "Dusk",
    accent: "#5a4fcf",
    palette: ["#5a4fcf", "#e0607e", "#f2a541", "#3fa7d6", "#8f63c9", "#2bb39a"],
    shapes: ["rounded", "rounded", "none"],
    line: { width: 2, style: "tapered" },
    rainbow: true,
    light: { background: "#f6f5fd", ink: "#1d1a3a", sub: "#6f6a96" },
    dark: { background: "#0e0c22", ink: "#ecebfb", sub: "#9b96c8" },
  },
  {
    family: "canyon",
    name: "Canyon",
    accent: "#b5562f",
    palette: ["#b5562f", "#d08c3f", "#7d8c4a", "#4f7a8c", "#9c4f5f", "#a77b56"],
    shapes: ["rect", "rounded", "underline"],
    line: { width: 2.4, style: "tapered" },
    light: { background: "#fbf5ee", ink: "#2e1d12", sub: "#8c7363" },
    dark: { background: "#1a110b", ink: "#f6e9de", sub: "#b39783" },
  },
  {
    family: "mint",
    name: "Mint",
    accent: "#1f9d6e",
    palette: ["#1f9d6e", "#45b7d1", "#f2b134", "#ef6f6c", "#7c6fd8", "#5fb85a"],
    shapes: ["rounded", "rect", "rect"],
    line: { width: 1.5, style: "elbow" },
    rainbow: true,
    pattern: "none",
    light: { background: "#f3fbf7", ink: "#0f2a1f", sub: "#5f8272" },
    dark: { background: "#08170f", ink: "#e1f5eb", sub: "#88ab9b" },
  },
  {
    family: "blueprint",
    name: "Blueprint",
    accent: "#1d4ed8",
    palette: ["#1d4ed8", "#0891b2", "#4338ca", "#0f766e", "#2563eb", "#64748b"],
    shapes: ["rect", "rect", "rect"],
    line: { width: 1.4, style: "elbow" },
    fontFamily: '"JetBrains Mono", ui-monospace, Menlo, monospace',
    pattern: "grid",
    light: { background: "#f2f6fd", ink: "#0b1f4a", sub: "#5b6f96" },
    dark: { background: "#0a1838", ink: "#e3ecff", sub: "#8ea4cf" },
  },
  {
    family: "sketch",
    name: "Sketch",
    accent: "#3f3f46",
    palette: ["#3f3f46", "#c2410c", "#1d4ed8", "#15803d", "#a21caf", "#b45309"],
    shapes: ["ellipse", "underline", "none"],
    line: { width: 1.6, style: "curved" },
    fontFamily: '"Comic Neue", "Segoe Print", "Bradley Hand", cursive',
    pattern: "none",
    light: { background: "#fcfcf9", ink: "#27272a", sub: "#78776f" },
    dark: { background: "#171716", ink: "#f0efe9", sub: "#a6a59c" },
  },
  {
    family: "neon",
    name: "Neon",
    accent: "#d6249f",
    palette: ["#d6249f", "#00a6d6", "#7a3cff", "#16b86a", "#ff7a00", "#e8c400"],
    shapes: ["capsule", "rounded", "rounded"],
    line: { width: 2.2, style: "curved" },
    rainbow: true,
    light: { background: "#fbf8ff", ink: "#1f1430", sub: "#776a8f" },
    dark: { background: "#0b0714", ink: "#f4efff", sub: "#a596c2" },
  },
];

const FAMILIES: FamilySpec[] = [...HAND_MADE, ...MORE_FAMILIES, ...COLLECTION_FAMILIES];

export const THEMES: ThemeDef[] = FAMILIES.flatMap((f) => [build(f, "light"), build(f, "dark")]);

export const DEFAULT_THEME_ID = "aurora-light";

const byId = new Map(THEMES.map((t) => [t.id, t]));

export function themeById(id: string): ThemeDef {
  return byId.get(id) ?? (byId.get(DEFAULT_THEME_ID) as ThemeDef);
}

/** One entry per family, for the picker. */
export const THEME_FAMILIES = FAMILIES.map((f) => ({
  family: f.family,
  name: f.name,
  category: f.category ?? ("classic" as ThemeCategory),
}));
