/**
 * MindForge's own marker set: simple geometric glyphs drawn on a 20×20 grid.
 * Ids are stable strings stored in topic.markers ("priority-1", "flag-red", …).
 */
export type MarkerGroupId =
  "priority" | "progress" | "flag" | "star" | "person" | "arrow" | "smiley" | "symbol";

export interface MarkerDef {
  id: string;
  group: MarkerGroupId;
  label: string;
}

export interface MarkerGroup {
  id: MarkerGroupId;
  label: string;
  /** A topic holds at most one marker from an exclusive group. */
  exclusive: boolean;
  markers: MarkerDef[];
}

export const PRIORITY_COLORS = [
  "#e5484d",
  "#f76b15",
  "#e5a00d",
  "#30a46c",
  "#12a594",
  "#3e63dd",
  "#6e56cf",
  "#d6409f",
  "#8b8d98",
];
export const PROGRESS_STEPS = [0, 13, 25, 38, 50, 63, 75, 88, 100] as const;

export const COLORS: Record<string, string> = {
  red: "#e5484d",
  orange: "#f76b15",
  yellow: "#f5c518",
  green: "#30a46c",
  blue: "#3e63dd",
  purple: "#8e4ec6",
  gray: "#8b8d98",
};
const COLOR_NAMES = Object.keys(COLORS);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const ARROWS = ["up", "down", "left", "right", "up-right", "down-right", "both", "refresh"];
const SMILEYS = ["happy", "laugh", "neutral", "sad", "angry", "surprised", "love"];
const SYMBOLS = [
  "check",
  "cross",
  "question",
  "exclamation",
  "idea",
  "heart",
  "bolt",
  "clock",
  "pin",
  "info",
];

function defs(group: MarkerGroupId, names: readonly string[], label: (n: string) => string) {
  return names.map((n) => ({ id: `${group}-${n}`, group, label: label(n) }));
}

export const MARKER_GROUPS: MarkerGroup[] = [
  {
    id: "priority",
    label: "Priority",
    exclusive: true,
    markers: defs(
      "priority",
      ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
      (n) => `Priority ${n}`,
    ),
  },
  {
    id: "progress",
    label: "Progress",
    exclusive: true,
    markers: defs("progress", PROGRESS_STEPS.map(String), (n) => `${n}% done`),
  },
  {
    id: "flag",
    label: "Flags",
    exclusive: true,
    markers: defs("flag", COLOR_NAMES, (n) => `${cap(n)} flag`),
  },
  {
    id: "star",
    label: "Stars",
    exclusive: true,
    markers: defs("star", COLOR_NAMES, (n) => `${cap(n)} star`),
  },
  {
    id: "person",
    label: "People",
    exclusive: false,
    markers: defs("person", COLOR_NAMES, (n) => `${cap(n)} person`),
  },
  {
    id: "arrow",
    label: "Arrows",
    exclusive: true,
    markers: defs("arrow", ARROWS, (n) => `Arrow ${n.replace("-", " ")}`),
  },
  { id: "smiley", label: "Smileys", exclusive: true, markers: defs("smiley", SMILEYS, cap) },
  { id: "symbol", label: "Symbols", exclusive: false, markers: defs("symbol", SYMBOLS, cap) },
];

const BY_ID = new Map(MARKER_GROUPS.flatMap((g) => g.markers.map((m) => [m.id, m] as const)));

export function markerById(id: string): MarkerDef | undefined {
  return BY_ID.get(id);
}

export function groupOf(id: string): MarkerGroup | undefined {
  const def = BY_ID.get(id);
  return def && MARKER_GROUPS.find((g) => g.id === def.group);
}
