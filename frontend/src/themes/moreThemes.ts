/**
 * 84 more original theme families, generated from a name and an accent colour each.
 * Every family takes one of a few "looks" (shapes, branch line, background pattern, font)
 * in turn, so neighbouring themes in the picker differ in more than colour. Its rainbow
 * palette is spread around the colour wheel from the accent.
 */
import type { LineStyle, TopicShape } from "@/types/sheet";
import { contrast, mix, parseHex } from "./color";
import type { BackgroundPattern, FamilySpec } from "./themes";

interface Look {
  shapes: [TopicShape, TopicShape, TopicShape];
  line: { width: number; style: LineStyle };
  pattern: BackgroundPattern;
  fontFamily?: string;
}

export const SERIF = 'Georgia, "Times New Roman", serif';
export const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
export const HAND = '"Comic Neue", "Segoe Print", "Bradley Hand", cursive';

const LOOKS: Look[] = [
  {
    shapes: ["rounded", "rounded", "rounded"],
    line: { width: 1.6, style: "curved" },
    pattern: "dots",
  },
  {
    shapes: ["capsule", "capsule", "underline"],
    line: { width: 1.8, style: "curved" },
    pattern: "none",
  },
  {
    shapes: ["ellipse", "rounded", "none"],
    line: { width: 2.2, style: "tapered" },
    pattern: "dots",
  },
  { shapes: ["rect", "rect", "underline"], line: { width: 1.5, style: "elbow" }, pattern: "grid" },
  { shapes: ["rounded", "rect", "rect"], line: { width: 1.4, style: "straight" }, pattern: "none" },
  {
    shapes: ["capsule", "rounded", "rounded"],
    line: { width: 2, style: "curved" },
    pattern: "dots",
  },
  {
    shapes: ["rect", "rounded", "none"],
    line: { width: 2.4, style: "tapered" },
    pattern: "none",
    fontFamily: SERIF,
  },
  {
    shapes: ["ellipse", "capsule", "rounded"],
    line: { width: 1.8, style: "curved" },
    pattern: "grid",
  },
  {
    shapes: ["rect", "rect", "rect"],
    line: { width: 1.4, style: "elbow" },
    pattern: "grid",
    fontFamily: MONO,
  },
  {
    shapes: ["ellipse", "underline", "none"],
    line: { width: 1.6, style: "curved" },
    pattern: "none",
    fontFamily: HAND,
  },
];

/** [id, name, accent], roughly in order round the colour wheel, then neutrals. */
const SEEDS: [string, string, string][] = [
  ["cardinal", "Cardinal", "#c8102e"],
  ["ruby", "Ruby", "#b3133b"],
  ["poppy", "Poppy", "#e2483d"],
  ["cherry", "Cherry", "#a4243b"],
  ["brick", "Brick", "#a8432f"],
  ["cranberry", "Cranberry", "#9b1d42"],
  ["tangerine", "Tangerine", "#f28c28"],
  ["apricot", "Apricot", "#e9894a"],
  ["saffron", "Saffron", "#e8a317"],
  ["pumpkin", "Pumpkin", "#d9661f"],
  ["copper", "Copper", "#b87333"],
  ["rust", "Rust", "#a9441d"],
  ["marigold", "Marigold", "#e5a00d"],
  ["mustard", "Mustard", "#c9a227"],
  ["sunflower", "Sunflower", "#e3b505"],
  ["lemon", "Lemon", "#d4c20a"],
  ["honey", "Honey", "#d69e2e"],
  ["ochre", "Ochre", "#b88a1b"],
  ["amber", "Amber", "#e09500"],
  ["olive", "Olive", "#708238"],
  ["moss", "Moss", "#5a7d2a"],
  ["fern", "Fern", "#4f8a3c"],
  ["sage", "Sage", "#7a9a7e"],
  ["pine", "Pine", "#1f6f4a"],
  ["emerald", "Emerald", "#11906b"],
  ["jade", "Jade", "#00a37a"],
  ["lime", "Lime", "#6ea817"],
  ["meadow", "Meadow", "#3f9b4f"],
  ["basil", "Basil", "#3d7a3d"],
  ["pistachio", "Pistachio", "#8fb339"],
  ["cactus", "Cactus", "#5b8c5a"],
  ["juniper", "Juniper", "#3a6b5e"],
  ["teal", "Teal", "#0f7c80"],
  ["seafoam", "Seafoam", "#3aa68f"],
  ["aqua", "Aqua", "#0aa4b5"],
  ["glacier", "Glacier", "#4a9bb5"],
  ["reef", "Reef", "#00897b"],
  ["ice", "Ice", "#3d9fc4"],
  ["peacock", "Peacock", "#00708a"],
  ["spruce", "Spruce", "#2e6e6a"],
  ["cobalt", "Cobalt", "#1f4fbf"],
  ["sapphire", "Sapphire", "#1e5aa8"],
  ["azure", "Azure", "#2b7de9"],
  ["denim", "Denim", "#3b5b92"],
  ["navy", "Navy", "#1c2f6b"],
  ["sky", "Sky", "#3b9ae1"],
  ["harbor", "Harbor", "#2f5d7c"],
  ["steel", "Steel", "#4a6a8a"],
  ["indigo", "Indigo", "#3f37c9"],
  ["ocean", "Ocean", "#1565a8"],
  ["cornflower", "Cornflower", "#5072d6"],
  ["storm", "Storm", "#5a6b7d"],
  ["twilight", "Twilight", "#4b3f8f"],
  ["violet", "Violet", "#7b3fe4"],
  ["amethyst", "Amethyst", "#8e4fc9"],
  ["plum", "Plum", "#7d3c6b"],
  ["lavender", "Lavender", "#8a72c8"],
  ["grape", "Grape", "#6a2c91"],
  ["iris", "Iris", "#5b4bc4"],
  ["mulberry", "Mulberry", "#8c2f6b"],
  ["heather", "Heather", "#8a6a9e"],
  ["wisteria", "Wisteria", "#9a7ad0"],
  ["rose", "Rose", "#d1495b"],
  ["flamingo", "Flamingo", "#ea5f89"],
  ["fuchsia", "Fuchsia", "#c2188f"],
  ["blush", "Blush", "#d6728a"],
  ["magenta", "Magenta", "#b5179e"],
  ["peony", "Peony", "#d4547e"],
  ["raspberry", "Raspberry", "#c21e56"],
  ["coral", "Coral", "#ef6f5c"],
  ["salmon", "Salmon", "#e0745c"],
  ["watermelon", "Watermelon", "#e64a5f"],
  ["charcoal", "Charcoal", "#374151"],
  ["graphite", "Graphite", "#4b5563"],
  ["stone", "Stone", "#78716c"],
  ["pewter", "Pewter", "#6b7280"],
  ["smoke", "Smoke", "#57534e"],
  ["ink", "Ink", "#1f2a44"],
  ["sand", "Sand", "#b0926a"],
  ["mocha", "Mocha", "#7b5a45"],
  ["cocoa", "Cocoa", "#6b4a3a"],
  ["walnut", "Walnut", "#6f4e37"],
  ["taupe", "Taupe", "#8b7d6b"],
  ["espresso", "Espresso", "#4e342e"],
];

export function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = (parseHex(hex) ?? [0, 0, 0]).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function fromHsl(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return `#${[f(0), f(8), f(4)]
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Six branch colours spread round the wheel from the accent, all mid-tone. */
function paletteFor(accent: string): string[] {
  const [h, s] = toHsl(accent);
  const sat = Math.min(0.72, Math.max(0.5, s));
  return [accent, ...[150, 40, 210, 280, 330].map((d) => fromHsl((h + d) % 360, sat, 0.45))];
}

/** A lighter accent for dark backgrounds, so the central topic doesn't sink into them. */
export function darkAccentFor(accent: string, background: string): string | undefined {
  let lifted = accent;
  for (let t = 0.15; contrast(lifted, background) < 2.2 && t <= 0.6; t += 0.15) {
    lifted = mix(accent, "#ffffff", t);
  }
  return lifted === accent ? undefined : lifted;
}

export const MORE_FAMILIES: FamilySpec[] = SEEDS.map(([family, name, accent], i) => {
  const look = LOOKS[i % LOOKS.length] as Look;
  const darkBackground = mix("#0b0d12", accent, 0.1);
  return {
    family,
    name,
    accent,
    darkAccent: darkAccentFor(accent, darkBackground),
    palette: paletteFor(accent),
    shapes: look.shapes,
    line: look.line,
    pattern: look.pattern,
    fontFamily: look.fontFamily,
    rainbow: i % 3 === 0,
    light: {
      background: mix("#ffffff", accent, 0.045),
      ink: mix("#111827", accent, 0.2),
      sub: mix("#6b7280", accent, 0.25),
    },
    dark: {
      background: darkBackground,
      ink: mix("#f8fafc", accent, 0.08),
      sub: mix("#9ca3af", accent, 0.2),
    },
  };
});
