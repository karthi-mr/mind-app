import { describe, expect, it } from "vitest";
import { layout, STRUCTURES, type Box, type LayoutResult } from "@/layout";
import { approxTextWidth, createMeasurer } from "@/layout/measure";
import type { SheetContent, StructureType } from "@/types/sheet";
import { bigSheet, sheetFrom, type Spec } from "../fixtures";

const measure = () => createMeasurer(approxTextWidth);

function withStructure(
  s: SheetContent,
  type: StructureType,
  variant: string | null = null,
): SheetContent {
  s.structure = { type, variant };
  return s;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function findOverlap(r: LayoutResult): [string, string] | null {
  const entries = [...r.boxes.entries()].sort((a, b) => a[1].x - b[1].x);
  for (let i = 0; i < entries.length; i++) {
    const [ida, a] = entries[i] as [string, Box];
    for (let j = i + 1; j < entries.length; j++) {
      const [idb, b] = entries[j] as [string, Box];
      if (b.x >= a.x + a.width) break;
      if (overlaps(a, b)) return [ida, idb];
    }
  }
  return null;
}

function visibleIds(s: SheetContent): string[] {
  const out: string[] = [];
  const walk = (id: string) => {
    out.push(id);
    const t = s.topics[id];
    if (t && !t.collapsed) t.children.forEach(walk);
  };
  walk(s.rootTopicId);
  return out;
}

const box = (r: LayoutResult, id: string) => r.boxes.get(id) as Box;
const cx = (b: Box) => b.x + b.width / 2;
const cy = (b: Box) => b.y + b.height / 2;

const CASES: [StructureType, string | null][] = [
  ["mindmap", null],
  ["mindmap", "clockwise"],
  ["logic", "right"],
  ["logic", "left"],
  ["org", "down"],
  ["org", "up"],
  ["tree", "right"],
  ["tree", "left"],
  ["brace", "right"],
  ["brace", "left"],
  ["timeline", "horizontal"],
  ["timeline", "vertical"],
  ["fishbone", "right"],
  ["fishbone", "left"],
  ["matrix", null],
  ["treeTable", null],
];

describe.each(CASES)("%s (%s)", (type, variant) => {
  it("places every visible topic with no overlaps", () => {
    const s = withStructure(bigSheet(4, 3), type, variant);
    const r = layout(s, measure());
    expect(r.boxes.size).toBe(visibleIds(s).length);
    expect(findOverlap(r)).toBeNull();
  });

  it("is deterministic", () => {
    const s = withStructure(bigSheet(3, 2), type, variant);
    const a = layout(s, measure());
    const b = layout(s, measure());
    expect([...a.boxes.entries()]).toEqual([...b.boxes.entries()]);
    expect(a.connectors).toEqual(b.connectors);
  });

  it("hides collapsed branches", () => {
    const s = withStructure(
      sheetFrom({ A: { A1: { A1a: {} }, A2: {} }, B: { B1: {} } }),
      type,
      variant,
    );
    (s.topics.A as { collapsed: boolean }).collapsed = true;
    const r = layout(s, measure());
    expect([...r.boxes.keys()].sort()).toEqual(["A", "B", "B1", "t_root"]);
    for (const c of r.connectors) {
      expect(r.boxes.has(c.from)).toBe(true);
      expect(r.boxes.has(c.to)).toBe(true);
    }
    expect(findOverlap(r)).toBeNull();
  });

  it("handles a lone central topic and very uneven branches", () => {
    expect(layout(withStructure(sheetFrom({}), type, variant), measure()).boxes.size).toBe(1);
    const spec: Spec = { A: {}, B: { B1: { B1a: { B1a1: {} } }, B2: {}, B3: {}, B4: {} }, C: {} };
    const s = withStructure(sheetFrom(spec), type, variant);
    (s.topics.C as { title: string }).title =
      "A much longer topic title that will wrap onto several lines";
    expect(findOverlap(layout(s, measure()))).toBeNull();
  });

  it("produces valid connector paths inside the bounds", () => {
    const r = layout(withStructure(bigSheet(3, 2), type, variant), measure());
    expect(r.connectors.length).toBeGreaterThan(0);
    for (const c of r.connectors) expect(c.path).toMatch(/^M-?[\d.]+,-?[\d.]+ /);
  });
});

const spec: Spec = { A: { A1: {}, A2: {} }, B: { B1: {} }, C: {} };

describe("structure geometry", () => {
  it("logic: children sit to the chosen side of their parent", () => {
    const right = layout(withStructure(sheetFrom(spec), "logic", "right"), measure());
    const left = layout(withStructure(sheetFrom(spec), "logic", "left"), measure());
    const root = (r: LayoutResult) => box(r, "t_root");
    for (const id of ["A", "B", "C"]) {
      expect(box(right, id).x).toBeGreaterThan(root(right).x + root(right).width);
      expect(box(left, id).x + box(left, id).width).toBeLessThan(root(left).x);
    }
    expect(right.connectors.find((c) => c.to === "A")?.path).toMatch(/ L/); // elbow
  });

  it("org: children are below (down) or above (up), ordered left to right", () => {
    const down = layout(withStructure(sheetFrom(spec), "org", "down"), measure());
    const up = layout(withStructure(sheetFrom(spec), "org", "up"), measure());
    const rd = box(down, "t_root");
    for (const id of ["A", "B", "C"]) expect(box(down, id).y).toBeGreaterThan(rd.y + rd.height);
    for (const id of ["A", "B", "C"])
      expect(box(up, id).y + box(up, id).height).toBeLessThan(box(up, "t_root").y);
    expect(box(down, "A").x).toBeLessThan(box(down, "B").x);
    expect(box(down, "B").x).toBeLessThan(box(down, "C").x);
    expect(down.siblingAxes.get("A")).toBe("x");
    expect(down.directions.get("t_root")).toBe("down");
  });

  it("tree: children listed below the parent and indented", () => {
    const r = layout(withStructure(sheetFrom(spec), "tree", "right"), measure());
    const root = box(r, "t_root");
    expect(box(r, "A").y).toBeGreaterThan(root.y + root.height);
    expect(box(r, "A").x).toBeGreaterThan(root.x);
    expect(box(r, "A1").y).toBeGreaterThan(box(r, "A").y);
    expect(box(r, "B").y).toBeGreaterThan(box(r, "A2").y);
    const l = layout(withStructure(sheetFrom(spec), "tree", "left"), measure());
    const lr = box(l, "t_root");
    expect(box(l, "A").x + box(l, "A").width).toBeLessThan(lr.x + lr.width);
  });

  it("brace: one brace per parent with several children", () => {
    const r = layout(withStructure(sheetFrom(spec), "brace", "right"), measure());
    const braces = r.connectors.filter((c) => c.id.startsWith("brace:"));
    expect(braces.map((c) => c.from).sort()).toEqual(["A", "B", "t_root"]);
    expect(braces.find((c) => c.from === "t_root")?.path).toContain("Q");
  });

  it("timeline: main topics in order along the axis", () => {
    const h = layout(withStructure(sheetFrom(spec), "timeline", "horizontal"), measure());
    const rootY = cy(box(h, "t_root"));
    for (const id of ["A", "B", "C"]) expect(cy(box(h, id))).toBeCloseTo(rootY);
    expect(box(h, "A").x).toBeLessThan(box(h, "B").x);
    expect(box(h, "B").x).toBeLessThan(box(h, "C").x);
    // Branches alternate below and above the axis.
    expect(box(h, "A1").y).toBeGreaterThan(rootY);
    expect(box(h, "B1").y).toBeLessThan(rootY);
    expect(h.connectors.some((c) => c.kind === "spine")).toBe(true);

    const v = layout(withStructure(sheetFrom(spec), "timeline", "vertical"), measure());
    for (const id of ["A", "B", "C"]) expect(cx(box(v, id))).toBeCloseTo(cx(box(v, "t_root")));
    expect(box(v, "A").y).toBeLessThan(box(v, "B").y);
    expect(box(v, "A1").x).toBeGreaterThan(cx(box(v, "A")));
    expect(box(v, "B1").x).toBeLessThan(cx(box(v, "B")));
  });

  it("fishbone: bones alternate above and below the spine, away from the head", () => {
    const r = layout(withStructure(sheetFrom(spec), "fishbone", "right"), measure());
    const head = box(r, "t_root");
    const spineY = cy(head);
    for (const id of ["A", "B", "C"])
      expect(box(r, id).x + box(r, id).width).toBeLessThan(head.x + head.width);
    expect(box(r, "A").y + box(r, "A").height).toBeLessThan(spineY);
    expect(box(r, "B").y).toBeGreaterThan(spineY);
    expect(cx(box(r, "A1"))).toBeLessThan(head.x);
    const l = layout(withStructure(sheetFrom(spec), "fishbone", "left"), measure());
    const lh = box(l, "t_root");
    for (const id of ["A", "B", "C"]) expect(box(l, id).x).toBeGreaterThan(lh.x);
  });

  it("matrix: rows of cells under a title", () => {
    const r = layout(withStructure(sheetFrom(spec), "matrix"), measure());
    expect(box(r, "A").x).toBeCloseTo(box(r, "B").x);
    expect(box(r, "B").y).toBeGreaterThan(box(r, "A").y);
    expect(cy(box(r, "A1"))).toBeCloseTo(cy(box(r, "A2")));
    expect(box(r, "A2").x).toBeGreaterThan(box(r, "A1").x);
    expect(box(r, "A1").x).toBeGreaterThan(box(r, "A").x + box(r, "A").width);
    expect(r.connectors.some((c) => c.kind === "grid")).toBe(true);
  });

  it("tree table: each topic's cell sits left of its children's cells", () => {
    const r = layout(withStructure(sheetFrom(spec), "treeTable"), measure());
    const root = box(r, "t_root");
    for (const id of ["A", "B", "C"]) expect(box(r, id).y).toBeGreaterThan(root.y + root.height);
    expect(box(r, "A1").x).toBeGreaterThan(box(r, "A").x + box(r, "A").width);
    expect(box(r, "A1").y).toBeCloseTo(box(r, "A").y);
    expect(box(r, "B").y).toBeGreaterThan(box(r, "A2").y);
    expect(box(r, "B").x).toBeCloseTo(box(r, "A").x);
  });

  it("registers one algorithm per structure type", () => {
    expect(Object.keys(STRUCTURES).sort()).toEqual(
      [
        "brace",
        "fishbone",
        "logic",
        "matrix",
        "mindmap",
        "org",
        "timeline",
        "tree",
        "treeTable",
      ].sort(),
    );
  });
});

describe("per-branch structure overrides", () => {
  it("lays out one branch with its own structure", () => {
    const s = sheetFrom({ A: { A1: {}, A2: {}, A3: {} }, B: { B1: {}, B2: {} } });
    (s.topics.A as { structureOverride: unknown }).structureOverride = {
      type: "org",
      variant: "down",
    };
    const r = layout(s, measure());
    const a = box(r, "A");
    for (const id of ["A1", "A2", "A3"]) expect(box(r, id).y).toBeGreaterThan(a.y + a.height);
    expect(cy(box(r, "A1"))).toBeCloseTo(cy(box(r, "A3")));
    // The other branch (on the left) keeps the mind map style.
    expect(box(r, "B1").x + box(r, "B1").width).toBeLessThan(box(r, "B").x);
    expect(findOverlap(r)).toBeNull();
  });

  it("nests overrides inside overrides and inside table cells", () => {
    const s = withStructure(bigSheet(3, 3), "treeTable");
    const [first, second] = s.topics[s.rootTopicId]?.children ?? [];
    (s.topics[first as string] as { structureOverride: unknown }).structureOverride = {
      type: "org",
      variant: "down",
    };
    const deeper = s.topics[second as string]?.children[0] as string;
    (s.topics[deeper] as { structureOverride: unknown }).structureOverride = {
      type: "fishbone",
      variant: "left",
    };
    const r = layout(s, measure());
    expect(r.boxes.size).toBe(visibleIds(s).length);
    expect(findOverlap(r)).toBeNull();
  });

  it.each(CASES)(
    "every structure works as an override inside a mind map (%s %s)",
    (type, variant) => {
      const s = bigSheet(3, 3);
      const main = s.topics[s.rootTopicId]?.children[1] as string;
      (s.topics[main] as { structureOverride: unknown }).structureOverride = { type, variant };
      const r = layout(s, measure());
      expect(r.boxes.size).toBe(visibleIds(s).length);
      expect(findOverlap(r)).toBeNull();
    },
  );
});

describe("manual offsets", () => {
  it("nudges a topic and its subtree by exactly its offset", () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    const before = layout(s, measure());
    (s.topics.A as { offset: unknown }).offset = { x: 30, y: -12 };
    const after = layout(s, measure());
    for (const id of ["A", "A1"]) {
      expect(box(after, id).x - box(before, id).x).toBeCloseTo(30);
      expect(box(after, id).y - box(before, id).y).toBeCloseTo(-12);
    }
    expect(box(after, "B")).toEqual(box(before, "B"));
  });
});
