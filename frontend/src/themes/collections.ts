/**
 * 100 more original themes in five collections of 20, each built around options the
 * classic themes don't use:
 * - Pastel: soft accents and backgrounds, light rounded topics.
 * - Bold: main topics filled with solid colour, thick lines.
 * - Outline: central topic drawn as a thick outline, main topics as outlines too.
 * - Minimal: muted colours, frameless subtopics, thin straight or elbow lines, no pattern.
 * - Duotone: two colours, one for the central topic and one for the main topics.
 *
 * And 100 more in five further collections:
 * - Nature: earthy greens, browns and berries; organic ovals and tapered branches.
 * - Retro: muted vintage colours on cream or warm-dark paper, ruled lines, serif and
 *   typewriter fonts, square boxes and elbow lines.
 * - Vivid: saturated colours on a strongly tinted canvas, thick outlined main topics,
 *   rainbow branches and a cross pattern.
 * - Contrast: pure white or black canvas, deep colours, thick borders everywhere, for
 *   projectors, printing and low vision.
 * - Geometric: diamond central topic, square main topics, straight lines on a grid.
 */
import type { LineStyle, TopicShape } from "@/types/sheet";
import { mix } from "./color";
import { HAND, MONO, SERIF, darkAccentFor, fromHsl, toHsl } from "./moreThemes";
import type { BackgroundPattern, FamilySpec, MainStyle, ThemeCategory } from "./themes";

interface Variant {
  shapes: [TopicShape, TopicShape, TopicShape];
  line: { width: number; style: LineStyle };
  pattern: BackgroundPattern;
  fontFamily?: string;
}

interface Collection {
  category: ThemeCategory;
  central: "solid" | "outline";
  mainStyle: MainStyle;
  borderWidth?: number;
  /** Saturation and lightness of the rainbow palette. */
  tone: { s: [number, number]; l: number };
  /** How strongly the accent tints the light and dark backgrounds. */
  tint: { light: number; dark: number };
  /** Variants are used in turn, so neighbours differ in shape, line and font. */
  variants: Variant[];
  rainbowEvery: number;
  /** Canvas colours before the accent tint (default white and near-black). */
  base?: { light: string; dark: string };
  /** Text colours before the accent tint (default slate). */
  ink?: { light: string; dark: string; lightSub: string; darkSub: string };
  /** How strongly the accent tints the text (default 0.18 light, 0.06 dark). */
  inkTint?: number;
  /** Thicker, full-strength subtopic borders. */
  subBorderWidth?: number;
  seeds: [id: string, name: string, accent: string, secondary?: string][];
}

const COLLECTIONS: Collection[] = [
  {
    category: "pastel",
    central: "solid",
    mainStyle: "tint",
    tone: { s: [0.45, 0.65], l: 0.66 },
    tint: { light: 0.08, dark: 0.08 },
    rainbowEvery: 2,
    variants: [
      {
        shapes: ["capsule", "capsule", "rounded"],
        line: { width: 2, style: "curved" },
        pattern: "none",
      },
      {
        shapes: ["ellipse", "rounded", "rounded"],
        line: { width: 2.2, style: "tapered" },
        pattern: "dots",
      },
      {
        shapes: ["rounded", "capsule", "underline"],
        line: { width: 1.8, style: "curved" },
        pattern: "none",
        fontFamily: HAND,
      },
      {
        shapes: ["capsule", "rounded", "none"],
        line: { width: 1.8, style: "curved" },
        pattern: "dots",
      },
    ],
    seeds: [
      ["peach", "Peach", "#f4a582"],
      ["blossom", "Blossom", "#f2a7c3"],
      ["lilac", "Lilac", "#b9a3e3"],
      ["powder", "Powder", "#8fb8e8"],
      ["mintleaf", "Mint Leaf", "#8fd3b6"],
      ["butter", "Butter", "#f2d675"],
      ["melon", "Melon", "#f6a07a"],
      ["cottoncandy", "Cotton Candy", "#e7a6d8"],
      ["seaglass", "Sea Glass", "#9ed8cf"],
      ["periwinkle", "Periwinkle", "#a5adf0"],
      ["vanilla", "Vanilla", "#e8cf8f"],
      ["rosewater", "Rosewater", "#e8a0a8"],
      ["pearl", "Pearl", "#b8c4d6"],
      ["sorbet", "Sorbet", "#f28c9c"],
      ["macaron", "Macaron", "#d9a6c8"],
      ["celadon", "Celadon", "#a3c9a8"],
      ["babyblue", "Baby Blue", "#9cc9ef"],
      ["mauve", "Mauve", "#c9a0c4"],
      ["honeydew", "Honeydew", "#b5d99c"],
      ["haze", "Haze", "#b0b8e8"],
    ],
  },
  {
    category: "bold",
    central: "solid",
    mainStyle: "solid",
    borderWidth: 0,
    tone: { s: [0.65, 0.85], l: 0.44 },
    tint: { light: 0.04, dark: 0.12 },
    rainbowEvery: 2,
    variants: [
      {
        shapes: ["rect", "rect", "underline"],
        line: { width: 2.6, style: "elbow" },
        pattern: "none",
      },
      {
        shapes: ["capsule", "capsule", "rounded"],
        line: { width: 3, style: "tapered" },
        pattern: "dots",
      },
      {
        shapes: ["rounded", "rounded", "none"],
        line: { width: 2.4, style: "curved" },
        pattern: "none",
      },
      {
        shapes: ["rect", "rounded", "rounded"],
        line: { width: 2.2, style: "straight" },
        pattern: "grid",
        fontFamily: MONO,
      },
    ],
    seeds: [
      ["crimson", "Crimson", "#b91c1c"],
      ["inferno", "Inferno", "#dc2f02"],
      ["electric", "Electric", "#2563eb"],
      ["jungle", "Jungle", "#15803d"],
      ["royal", "Royal", "#4c1d95"],
      ["scarlet", "Scarlet", "#d62828"],
      ["ultramarine", "Ultramarine", "#3a0ca3"],
      ["tropic", "Tropic", "#0d9488"],
      ["magma", "Magma", "#9d0208"],
      ["blaze", "Blaze", "#f77f00"],
      ["volt", "Volt", "#65a30d"],
      ["thunder", "Thunder", "#334155"],
      ["midnight", "Midnight", "#1e1b4b"],
      ["riot", "Riot", "#e11d48"],
      ["signal", "Signal", "#ea580c"],
      ["atlas", "Atlas", "#1d4ed8"],
      ["venom", "Venom", "#16a34a"],
      ["orbit", "Orbit", "#7c3aed"],
      ["pulse", "Pulse", "#db2777"],
      ["summit", "Summit", "#0369a1"],
    ],
  },
  {
    category: "outline",
    central: "outline",
    mainStyle: "outline",
    borderWidth: 2,
    tone: { s: [0.55, 0.75], l: 0.42 },
    tint: { light: 0.02, dark: 0.06 },
    rainbowEvery: 3,
    variants: [
      {
        shapes: ["rounded", "rounded", "underline"],
        line: { width: 1.8, style: "curved" },
        pattern: "dots",
      },
      {
        shapes: ["ellipse", "capsule", "none"],
        line: { width: 2, style: "curved" },
        pattern: "none",
      },
      {
        shapes: ["rect", "rect", "rect"],
        line: { width: 1.6, style: "elbow" },
        pattern: "grid",
        fontFamily: MONO,
      },
      {
        shapes: ["capsule", "rounded", "underline"],
        line: { width: 1.8, style: "straight" },
        pattern: "none",
        fontFamily: SERIF,
      },
    ],
    seeds: [
      ["contour", "Contour", "#0f766e"],
      ["wire", "Wire", "#475569"],
      ["stencil", "Stencil", "#1f2937"],
      ["trace", "Trace", "#2563eb"],
      ["etch", "Etch", "#7c2d12"],
      ["ribbon", "Ribbon", "#be123c"],
      ["frame", "Frame", "#4338ca"],
      ["halo", "Halo", "#0891b2"],
      ["ring", "Ring", "#a21caf"],
      ["edge", "Edge", "#15803d"],
      ["hairline", "Hairline", "#57534e"],
      ["profile", "Profile", "#b45309"],
      ["silhouette", "Silhouette", "#111827"],
      ["lattice", "Lattice", "#0e7490"],
      ["filament", "Filament", "#c2410c"],
      ["thread", "Thread", "#9333ea"],
      ["chalk", "Chalk", "#64748b"],
      ["inkwell", "Inkwell", "#1e3a8a"],
      ["graph", "Graph", "#047857"],
      ["draft", "Draft", "#6d28d9"],
    ],
  },
  {
    category: "minimal",
    central: "solid",
    mainStyle: "tint",
    borderWidth: 1,
    tone: { s: [0.18, 0.32], l: 0.46 },
    tint: { light: 0.03, dark: 0.05 },
    rainbowEvery: 0,
    variants: [
      {
        shapes: ["rounded", "underline", "none"],
        line: { width: 1.2, style: "straight" },
        pattern: "none",
      },
      { shapes: ["rect", "rect", "none"], line: { width: 1.2, style: "elbow" }, pattern: "none" },
      {
        shapes: ["rounded", "rounded", "none"],
        line: { width: 1.3, style: "curved" },
        pattern: "none",
        fontFamily: SERIF,
      },
      {
        shapes: ["capsule", "underline", "none"],
        line: { width: 1.1, style: "straight" },
        pattern: "none",
      },
    ],
    seeds: [
      ["zen", "Zen", "#44403c"],
      ["mono", "Mono", "#18181b"],
      ["nordic", "Nordic", "#5b7083"],
      ["linen", "Linen", "#a8916f"],
      ["fog", "Fog", "#6b7280"],
      ["ash", "Ash", "#52525b"],
      ["porcelain", "Porcelain", "#7d8ca3"],
      ["quartz", "Quartz", "#8b8fa3"],
      ["birch", "Birch", "#8a7f6a"],
      ["cloud", "Cloud", "#7a8ca8"],
      ["dune", "Dune", "#a18a68"],
      ["flint", "Flint", "#4b5563"],
      ["clay", "Clay", "#9a6b52"],
      ["bamboo", "Bamboo", "#6b8e4e"],
      ["shale", "Shale", "#5a6672"],
      ["oat", "Oat", "#a39272"],
      ["drift", "Drift", "#6f8f8f"],
      ["pebble", "Pebble", "#7b7d7f"],
      ["haiku", "Haiku", "#3f3f46"],
      ["dawn", "Dawn", "#b07a7a"],
    ],
  },
  {
    category: "duotone",
    central: "solid",
    mainStyle: "solid",
    borderWidth: 0,
    tone: { s: [0.55, 0.75], l: 0.45 },
    tint: { light: 0.05, dark: 0.1 },
    rainbowEvery: 0,
    variants: [
      {
        shapes: ["ellipse", "rounded", "underline"],
        line: { width: 2, style: "curved" },
        pattern: "none",
      },
      {
        shapes: ["rect", "capsule", "rounded"],
        line: { width: 2.2, style: "tapered" },
        pattern: "dots",
      },
      {
        shapes: ["capsule", "rect", "underline"],
        line: { width: 1.8, style: "elbow" },
        pattern: "grid",
      },
      {
        shapes: ["rounded", "capsule", "none"],
        line: { width: 2, style: "curved" },
        pattern: "none",
        fontFamily: HAND,
      },
    ],
    seeds: [
      ["sunset", "Sunset", "#f97316", "#7c3aed"],
      ["tropical", "Tropical", "#0d9488", "#d97706"],
      ["berry", "Berry", "#be185d", "#4f46e5"],
      ["retro", "Retro", "#e76f51", "#2a9d8f"],
      ["candy", "Candy", "#ec4899", "#0891b2"],
      ["forestfire", "Forest Fire", "#166534", "#ea580c"],
      ["arctic", "Arctic", "#0ea5e9", "#334155"],
      ["vintage", "Vintage", "#9c6644", "#3d5a80"],
      ["festival", "Festival", "#c026d3", "#ca8a04"],
      ["oceansun", "Ocean Sun", "#0369a1", "#f59e0b"],
      ["lava", "Lava", "#b91c1c", "#f59e0b"],
      ["galaxy", "Galaxy", "#4c1d95", "#0891b2"],
      ["pop", "Pop", "#ef4444", "#3b82f6"],
      ["autumn", "Autumn", "#b45309", "#7f1d1d"],
      ["spring", "Spring", "#16a34a", "#db2777"],
      ["royalgold", "Royal Gold", "#1e3a8a", "#ca8a04"],
      ["coralreef", "Coral Reef", "#f43f5e", "#0891b2"],
      ["desert", "Desert", "#c2410c", "#0f766e"],
      ["velvet", "Velvet", "#7e22ce", "#be123c"],
      ["cyberpunk", "Cyberpunk", "#db2777", "#0e7490"],
    ],
  },
  {
    category: "nature",
    central: "solid",
    mainStyle: "tint",
    tone: { s: [0.3, 0.5], l: 0.42 },
    tint: { light: 0.1, dark: 0.12 },
    rainbowEvery: 3,
    variants: [
      {
        shapes: ["ellipse", "capsule", "rounded"],
        line: { width: 2.6, style: "tapered" },
        pattern: "none",
      },
      {
        shapes: ["capsule", "rounded", "underline"],
        line: { width: 2, style: "curved" },
        pattern: "dots",
        fontFamily: SERIF,
      },
      {
        shapes: ["ellipse", "ellipse", "none"],
        line: { width: 3, style: "tapered" },
        pattern: "none",
      },
      {
        shapes: ["rounded", "capsule", "rounded"],
        line: { width: 1.8, style: "curved" },
        pattern: "dots",
        fontFamily: HAND,
      },
    ],
    seeds: [
      ["lichen", "Lichen", "#7d8f4e"],
      ["bracken", "Bracken", "#8a6a3a"],
      ["willow", "Willow", "#5f8f4f"],
      ["thistle", "Thistle", "#8e6aa0"],
      ["hazel", "Hazel", "#9b7046"],
      ["cedar", "Cedar", "#8b4f2e"],
      ["evergreen", "Evergreen", "#2e6b48"],
      ["rosehip", "Rosehip", "#b2483a"],
      ["kelp", "Kelp", "#4f6b3a"],
      ["barley", "Barley", "#b08d45"],
      ["larch", "Larch", "#a8743a"],
      ["wildflower", "Wildflower", "#c25a7c"],
      ["riverbed", "Riverbed", "#4f7a8a"],
      ["acorn", "Acorn", "#8a5a2b"],
      ["fjord", "Fjord", "#3c6e8f"],
      ["marsh", "Marsh", "#6b7f4a"],
      ["canopy", "Canopy", "#3f7d3a"],
      ["mushroom", "Mushroom", "#8c7058"],
      ["driftwood", "Driftwood", "#857057"],
      ["saddle", "Saddle", "#8b5a3c"],
    ],
  },
  {
    category: "retro",
    central: "solid",
    mainStyle: "outline",
    borderWidth: 2,
    tone: { s: [0.35, 0.55], l: 0.46 },
    tint: { light: 0.05, dark: 0.08 },
    base: { light: "#fbf3e2", dark: "#1d1914" },
    ink: { light: "#2b2118", dark: "#f6ecda", lightSub: "#6e5f4b", darkSub: "#b9a98f" },
    inkTint: 0.08,
    rainbowEvery: 4,
    variants: [
      {
        shapes: ["rect", "rect", "underline"],
        line: { width: 1.8, style: "elbow" },
        pattern: "lines",
        fontFamily: SERIF,
      },
      {
        shapes: ["rounded", "rect", "rect"],
        line: { width: 1.6, style: "straight" },
        pattern: "lines",
        fontFamily: MONO,
      },
      {
        shapes: ["capsule", "rounded", "underline"],
        line: { width: 2, style: "curved" },
        pattern: "none",
        fontFamily: SERIF,
      },
      {
        shapes: ["rect", "rounded", "none"],
        line: { width: 1.8, style: "elbow" },
        pattern: "dots",
        fontFamily: MONO,
      },
    ],
    seeds: [
      ["avocado", "Avocado", "#7d8a2e"],
      ["harvest", "Harvest", "#c0802a"],
      ["burntorange", "Burnt Orange", "#c4561c"],
      ["teak", "Teak", "#8f5a32"],
      ["diner", "Diner", "#c23b3b"],
      ["jukebox", "Jukebox", "#2f7f8f"],
      ["polaroid", "Polaroid", "#b88a2c"],
      ["typewriter", "Typewriter", "#4a4a4a"],
      ["cassette", "Cassette", "#b85c38"],
      ["vinyl", "Vinyl", "#3a3a5c"],
      ["mintjulep", "Mint Julep", "#4f9682"],
      ["sepia", "Sepia", "#8a6440"],
      ["tweed", "Tweed", "#7a6a4f"],
      ["rotary", "Rotary", "#2f5f8a"],
      ["postcard", "Postcard", "#c76b4a"],
      ["drivein", "Drive-In", "#a83a5c"],
      ["telegram", "Telegram", "#6b5a8a"],
      ["lounge", "Lounge", "#8f3f5f"],
      ["gramophone", "Gramophone", "#6f4a2f"],
      ["boardwalk", "Boardwalk", "#2f86a0"],
    ],
  },
  {
    category: "vivid",
    central: "solid",
    mainStyle: "outline",
    borderWidth: 2.5,
    tone: { s: [0.85, 1], l: 0.52 },
    tint: { light: 0.06, dark: 0.2 },
    rainbowEvery: 1,
    variants: [
      {
        shapes: ["capsule", "rounded", "rounded"],
        line: { width: 2.6, style: "curved" },
        pattern: "cross",
      },
      {
        shapes: ["rounded", "capsule", "underline"],
        line: { width: 3, style: "tapered" },
        pattern: "cross",
      },
      {
        shapes: ["ellipse", "rounded", "rounded"],
        line: { width: 2.4, style: "curved" },
        pattern: "dots",
      },
      {
        shapes: ["capsule", "capsule", "none"],
        line: { width: 2.8, style: "elbow" },
        pattern: "cross",
      },
    ],
    seeds: [
      ["prism", "Prism", "#e0218a"],
      ["laser", "Laser", "#ff2d55"],
      ["spectrum", "Spectrum", "#7a3cff"],
      ["hyper", "Hyper", "#0091ea"],
      ["flare", "Flare", "#ff6a00"],
      ["kinetic", "Kinetic", "#00a676"],
      ["ultraviolet", "Ultraviolet", "#8f00ff"],
      ["turbo", "Turbo", "#ff1744"],
      ["radiant", "Radiant", "#f5a300"],
      ["plasma", "Plasma", "#d500f9"],
      ["ion", "Ion", "#00a5c4"],
      ["nova", "Nova", "#ff4081"],
      ["quasar", "Quasar", "#651fff"],
      ["zest", "Zest", "#5fae00"],
      ["strobe", "Strobe", "#f50057"],
      ["dynamo", "Dynamo", "#2979ff"],
      ["fever", "Fever", "#ff3d00"],
      ["glow", "Glow", "#00b386"],
      ["sparkle", "Sparkle", "#e040fb"],
      ["rocket", "Rocket", "#ff5252"],
    ],
  },
  {
    category: "contrast",
    central: "solid",
    mainStyle: "outline",
    borderWidth: 2.5,
    subBorderWidth: 2,
    tone: { s: [0.6, 0.8], l: 0.32 },
    tint: { light: 0, dark: 0 },
    base: { light: "#ffffff", dark: "#000000" },
    ink: { light: "#000000", dark: "#ffffff", lightSub: "#2e2e2e", darkSub: "#d9d9d9" },
    inkTint: 0,
    rainbowEvery: 0,
    variants: [
      {
        shapes: ["rect", "rect", "rect"],
        line: { width: 2.5, style: "straight" },
        pattern: "none",
      },
      {
        shapes: ["rounded", "rounded", "rounded"],
        line: { width: 2.5, style: "elbow" },
        pattern: "none",
      },
      {
        shapes: ["capsule", "rect", "rect"],
        line: { width: 3, style: "curved" },
        pattern: "none",
        fontFamily: SERIF,
      },
      {
        shapes: ["rect", "rounded", "rounded"],
        line: { width: 2.5, style: "elbow" },
        pattern: "none",
        fontFamily: MONO,
      },
    ],
    seeds: [
      ["obsidian", "Obsidian", "#1a1a1a"],
      ["beacon", "Beacon", "#b00020"],
      ["anchor", "Anchor", "#0b3d91"],
      ["keystone", "Keystone", "#005f3c"],
      ["sentinel", "Sentinel", "#6a1b9a"],
      ["lighthouse", "Lighthouse", "#b23600"],
      ["marker", "Marker", "#00695c"],
      ["compass", "Compass", "#1f4e79"],
      ["headline", "Headline", "#8b0000"],
      ["verdict", "Verdict", "#4a148c"],
      ["banner", "Banner", "#0d47a1"],
      ["ledger", "Ledger", "#1b5e20"],
      ["monument", "Monument", "#3e2723"],
      ["bulletin", "Bulletin", "#b71c1c"],
      ["crest", "Crest", "#283593"],
      ["pillar", "Pillar", "#004d40"],
      ["clarity", "Clarity", "#01579b"],
      ["benchmark", "Benchmark", "#33691e"],
      ["emblem", "Emblem", "#880e4f"],
      ["fortress", "Fortress", "#263238"],
    ],
  },
  {
    category: "geometric",
    central: "solid",
    mainStyle: "tint",
    borderWidth: 2,
    tone: { s: [0.55, 0.75], l: 0.48 },
    tint: { light: 0.04, dark: 0.08 },
    rainbowEvery: 2,
    variants: [
      {
        shapes: ["diamond", "rect", "rect"],
        line: { width: 1.8, style: "straight" },
        pattern: "grid",
      },
      {
        shapes: ["diamond", "rect", "underline"],
        line: { width: 2, style: "elbow" },
        pattern: "cross",
        fontFamily: MONO,
      },
      {
        shapes: ["rect", "diamond", "rect"],
        line: { width: 1.8, style: "straight" },
        pattern: "grid",
      },
      {
        shapes: ["diamond", "rect", "none"],
        line: { width: 2.2, style: "elbow" },
        pattern: "cross",
      },
    ],
    seeds: [
      ["vertex", "Vertex", "#3a5ccc"],
      ["polygon", "Polygon", "#d0523a"],
      ["hexa", "Hexa", "#2a9d8f"],
      ["cube", "Cube", "#6d4bc4"],
      ["axis", "Axis", "#c2185b"],
      ["tangent", "Tangent", "#e06500"],
      ["vector", "Vector", "#00838f"],
      ["radius", "Radius", "#5e35b1"],
      ["matrix", "Matrix", "#2e7d32"],
      ["rhombus", "Rhombus", "#ad1457"],
      ["pyramid", "Pyramid", "#b07d12"],
      ["octagon", "Octagon", "#455a64"],
      ["tesseract", "Tesseract", "#4527a0"],
      ["facet", "Facet", "#00897b"],
      ["bauhaus", "Bauhaus", "#d32f2f"],
      ["mosaic", "Mosaic", "#1565c0"],
      ["origami", "Origami", "#e65100"],
      ["isometric", "Isometric", "#37474f"],
      ["fractal", "Fractal", "#6a1b9a"],
      ["quadrant", "Quadrant", "#558b2f"],
    ],
  },
];

function paletteFor(c: Collection, accent: string, secondary?: string): string[] {
  const [h, s] = toHsl(accent);
  const sat = Math.min(c.tone.s[1], Math.max(c.tone.s[0], s));
  const spread = [150, 40, 210, 280, 330].map((d) => fromHsl((h + d) % 360, sat, c.tone.l));
  return secondary ? [accent, secondary, ...spread.slice(0, 4)] : [accent, ...spread];
}

export const COLLECTION_FAMILIES: FamilySpec[] = COLLECTIONS.flatMap((c) =>
  c.seeds.map(([family, name, accent, secondary], i): FamilySpec => {
    const v = c.variants[i % c.variants.length] as Variant;
    const base = c.base ?? { light: "#ffffff", dark: "#0b0d12" };
    const ink = c.ink ?? {
      light: "#111827",
      dark: "#f8fafc",
      lightSub: "#6b7280",
      darkSub: "#9ca3af",
    };
    const inkTint = c.inkTint ?? 1;
    const darkBackground = mix(base.dark, accent, c.tint.dark);
    return {
      family,
      name,
      category: c.category,
      accent,
      darkAccent: darkAccentFor(accent, darkBackground),
      secondary,
      central: c.central,
      mainStyle: c.mainStyle,
      borderWidth: c.borderWidth,
      palette: paletteFor(c, accent, secondary),
      shapes: v.shapes,
      line: v.line,
      pattern: v.pattern,
      fontFamily: v.fontFamily,
      rainbow: c.rainbowEvery > 0 && i % c.rainbowEvery === 0,
      subBorderWidth: c.subBorderWidth,
      light: {
        background: mix(base.light, accent, c.tint.light),
        ink: mix(ink.light, accent, 0.18 * inkTint),
        sub: mix(ink.lightSub, accent, 0.22 * inkTint),
      },
      dark: {
        background: darkBackground,
        ink: mix(ink.dark, accent, 0.06 * inkTint),
        sub: mix(ink.darkSub, accent, 0.18 * inkTint),
      },
    };
  }),
);
