/**
 * The app's accent colours. Each one recolours buttons, highlights, the header gradient and the
 * logo; map themes are separate. The CSS variables for every accent live in
 * `src/styles/accents.css`, generated from this list by `tests/accents.test.ts`
 * (`npx vitest run tests/accents.test.ts -u` rewrites it).
 */
export interface Accent {
  id: string;
  label: string;
  /** Tailwind colour family for the 50–900 scale (Ember has its own). */
  family: string;
  /** Header and button gradient, light mode. White text must stay readable on every stop. */
  stops: [string, string, string];
  /** The same gradient for dark mode. */
  darkStops: [string, string, string];
}

export const ACCENTS: Accent[] = [
  {
    id: "ember",
    label: "Ember",
    family: "ember",
    stops: ["#c42e08", "#e11d48", "#be185d"],
    darkStops: ["#7d2210", "#881337", "#701a75"],
  },
  {
    id: "amber",
    label: "Amber",
    family: "amber",
    stops: ["#b45309", "#c2410c", "#b91c1c"],
    darkStops: ["#78350f", "#7c2d12", "#7f1d1d"],
  },
  {
    id: "ruby",
    label: "Ruby",
    family: "red",
    stops: ["#b91c1c", "#be123c", "#9f1239"],
    darkStops: ["#7f1d1d", "#881337", "#4c0519"],
  },
  {
    id: "berry",
    label: "Berry",
    family: "pink",
    stops: ["#be123c", "#be185d", "#a21caf"],
    darkStops: ["#881337", "#831843", "#701a75"],
  },
  {
    id: "violet",
    label: "Violet",
    family: "violet",
    stops: ["#6d28d9", "#9333ea", "#a21caf"],
    darkStops: ["#4c1d95", "#581c87", "#701a75"],
  },
  {
    id: "ocean",
    label: "Ocean",
    family: "blue",
    stops: ["#0369a1", "#2563eb", "#4f46e5"],
    darkStops: ["#0c4a6e", "#1e3a8a", "#312e81"],
  },
  {
    id: "forest",
    label: "Forest",
    family: "emerald",
    stops: ["#047857", "#0f766e", "#0e7490"],
    darkStops: ["#064e3b", "#134e4a", "#164e63"],
  },
  {
    id: "graphite",
    label: "Graphite",
    family: "slate",
    stops: ["#334155", "#475569", "#1e293b"],
    darkStops: ["#1e293b", "#334155", "#0f172a"],
  },
];

export type AccentId = string;
export const DEFAULT_ACCENT = "ember";
export const isAccent = (id: unknown): id is AccentId =>
  typeof id === "string" && ACCENTS.some((a) => a.id === id);

/** A round swatch's background: the accent's light-mode gradient. */
export const swatchStyle = (a: Accent) => ({
  backgroundImage: `linear-gradient(135deg, ${a.stops[0]}, ${a.stops[1]} 60%, ${a.stops[2]})`,
});
