/** The structures users can pick, with their variants, for the inspector and validation. */
import type { StructureType } from "@/types/sheet";

export interface VariantInfo {
  id: string | null;
  label: string;
}

export interface StructureInfo {
  type: StructureType;
  label: string;
  hint: string;
  /** Variants for the whole map; the first is the default. */
  variants: VariantInfo[];
  /** Variants when used for one branch (the central-topic-only variants removed). */
  branchVariants?: VariantInfo[];
}

const sides = (a: string, b: string): VariantInfo[] => [
  { id: a, label: a[0]?.toUpperCase() + a.slice(1) },
  { id: b, label: b[0]?.toUpperCase() + b.slice(1) },
];

export const STRUCTURE_CATALOG: StructureInfo[] = [
  {
    type: "mindmap",
    label: "Mind map",
    hint: "Main topics around the central topic",
    variants: [
      { id: null, label: "Balanced" },
      { id: "clockwise", label: "Clockwise" },
      { id: "anticlockwise", label: "Anticlockwise" },
    ],
    branchVariants: sides("right", "left"),
  },
  {
    type: "logic",
    label: "Logic chart",
    hint: "Branches grow to one side",
    variants: sides("right", "left"),
  },
  {
    type: "org",
    label: "Org chart",
    hint: "Children side by side below",
    variants: sides("down", "up"),
  },
  {
    type: "tree",
    label: "Tree chart",
    hint: "Indented list with a trunk",
    variants: sides("right", "left"),
  },
  {
    type: "brace",
    label: "Brace map",
    hint: "Children grouped by braces",
    variants: sides("right", "left"),
  },
  {
    type: "timeline",
    label: "Timeline",
    hint: "Main topics in order along an axis",
    variants: sides("horizontal", "vertical"),
  },
  {
    type: "fishbone",
    label: "Fishbone",
    hint: "Causes on bones leading to the head",
    variants: [
      { id: "right", label: "Head right" },
      { id: "left", label: "Head left" },
    ],
  },
  {
    type: "matrix",
    label: "Matrix",
    hint: "Rows of cells",
    variants: [{ id: null, label: "Grid" }],
  },
  {
    type: "treeTable",
    label: "Tree table",
    hint: "The outline as nested cells",
    variants: [{ id: null, label: "Table" }],
  },
];

export function structureInfo(type: StructureType): StructureInfo {
  return STRUCTURE_CATALOG.find((s) => s.type === type) ?? (STRUCTURE_CATALOG[0] as StructureInfo);
}

export function variantsFor(type: StructureType, branch: boolean): VariantInfo[] {
  const info = structureInfo(type);
  return (branch && info.branchVariants) || info.variants;
}

/** The variant actually in effect (null or unknown values fall back to the default). */
export function effectiveVariant(
  type: StructureType,
  variant: string | null | undefined,
  branch: boolean,
): string | null {
  const list = variantsFor(type, branch);
  return (list.find((v) => v.id === (variant ?? null)) ?? list[0])?.id ?? null;
}
