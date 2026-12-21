import { describe, expect, it } from "vitest";
import { layout, type Box, type LayoutResult } from "@/layout";
import { approxTextWidth, createMeasurer } from "@/layout/measure";
import { addBoundary, addCallout, addRelationship, addSummary } from "@/store/extrasOps";
import type { SheetContent } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

const measure = () => createMeasurer(approxTextWidth);
const box = (r: LayoutResult, id: string) => r.boxes.get(id) as Box;
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function base(): SheetContent {
  return sheetFrom({ A: { A1: {}, A2: {}, A3: {} }, B: { B1: {} } });
}

describe("summaries", () => {
  it("places the summary topic beside the range, past every topic in it", () => {
    const s = base();
    const id = addSummary(s, ["A1", "A2"]) as string;
    const r = layout(s, measure());
    const sum = box(r, id);
    for (const t of ["A1", "A2"]) expect(sum.x).toBeGreaterThan(box(r, t).x + box(r, t).width);
    const a1 = box(r, "A1");
    const a2 = box(r, "A2");
    expect(sum.y + sum.height / 2).toBeCloseTo((a1.y + a2.y + a2.height) / 2, 0);
    expect(r.connectors.find((c) => c.kind === "summary")?.path).toContain("Q");
    for (const [other, b] of r.boxes) if (other !== id) expect(overlaps(sum, b)).toBe(false);
  });

  it("goes below siblings that sit in a row (org chart)", () => {
    const s = base();
    s.structure = { type: "org", variant: "down" };
    const id = addSummary(s, ["A", "B"]) as string;
    const r = layout(s, measure());
    const lowest = Math.max(...["A1", "A2", "A3", "B1"].map((t) => box(r, t).y + box(r, t).height));
    expect(box(r, id).y).toBeGreaterThan(lowest);
  });

  it("disappears with a collapsed parent", () => {
    const s = base();
    const id = addSummary(s, ["A1"]) as string;
    (s.topics.A as { collapsed: boolean }).collapsed = true;
    expect(layout(s, measure()).boxes.has(id)).toBe(false);
  });
});

describe("callouts", () => {
  it("floats the bubble above its topic with a tail", () => {
    const s = base();
    const id = addCallout(s, "B") as string;
    const r = layout(s, measure());
    expect(box(r, id).y + box(r, id).height).toBeLessThan(box(r, "B").y);
    const tail = r.connectors.find((c) => c.kind === "callout");
    expect(tail?.filled).toBe(true);
  });
});

describe("boundaries", () => {
  it("encloses the whole branch of every topic in the range", () => {
    const s = base();
    const id = addBoundary(s, ["A"]) as string;
    s.boundaries[0] = {
      ...(s.boundaries[0] as SheetContent["boundaries"][number]),
      title: "Scope",
    };
    const r = layout(s, measure());
    const g = r.boundaries.find((b) => b.id === id) as { box: Box; titleHeight: number };
    for (const t of ["A", "A1", "A2", "A3"]) {
      const b = box(r, t);
      expect(b.x).toBeGreaterThan(g.box.x);
      expect(b.y).toBeGreaterThan(g.box.y + g.titleHeight);
      expect(b.x + b.width).toBeLessThan(g.box.x + g.box.width);
    }
    expect(overlaps(g.box, box(r, "B1"))).toBe(false);
  });
});

describe("relationships", () => {
  it("runs from edge to edge and honours stored control points", () => {
    const s = base();
    addRelationship(s, "A1", "B1", "r1");
    let r = layout(s, measure());
    let g = r.relationships[0];
    const a = box(r, "A1");
    const onEdge = (p: { x: number; y: number }, b: Box) =>
      Math.abs(p.x - b.x) < 0.5 ||
      Math.abs(p.x - b.x - b.width) < 0.5 ||
      Math.abs(p.y - b.y) < 0.5 ||
      Math.abs(p.y - b.y - b.height) < 0.5;
    expect(g && onEdge(g.start, a)).toBe(true);
    expect(g && onEdge(g.end, box(r, "B1"))).toBe(true);

    s.relationships[0]!.controlPoints = [
      { x: 0, y: -200 },
      { x: 0, y: -200 },
    ];
    r = layout(s, measure());
    g = r.relationships[0];
    expect(g?.c1.y).toBeCloseTo(a.y + a.height / 2 - 200);
    expect(r.bounds.y).toBeLessThanOrEqual(g?.c1.y ?? 0);
  });

  it("skips relationships whose topics are hidden", () => {
    const s = base();
    addRelationship(s, "A1", "B1");
    (s.topics.A as { collapsed: boolean }).collapsed = true;
    expect(layout(s, measure()).relationships).toEqual([]);
  });
});

describe("branch line styles", () => {
  it("uses the topic's own line style, filling tapered branches", () => {
    const s = base();
    (s.topics.A as { style: object }).style = { lineStyle: "tapered" };
    (s.topics.B as { style: object }).style = { lineStyle: "straight" };
    const r = layout(s, measure(), {
      siblingGap: 14,
      levelGap: 36,
      rootGap: 64,
      lineStyleOf: (id) => s.topics[id]?.style.lineStyle,
    });
    const toA1 = r.connectors.find((c) => c.to === "A1");
    expect(toA1?.filled).toBe(true);
    expect(toA1?.path).toMatch(/Z$/);
    expect(r.connectors.find((c) => c.to === "B1")?.path).toMatch(
      /^M[-\d.]+,[-\d.]+ L[-\d.]+,[-\d.]+$/,
    );
  });

  it("uses the theme default for mind maps", () => {
    const s = base();
    const r = layout(s, measure(), {
      siblingGap: 14,
      levelGap: 36,
      rootGap: 64,
      defaultLineStyle: "elbow",
    });
    expect(r.connectors.find((c) => c.to === "A1")?.path.split(" L").length).toBe(4);
  });
});

describe("shapes", () => {
  it("makes ellipses and diamonds larger than their content", () => {
    const m = measure();
    const s = base();
    const plain = m(s.topics.A1!, 2);
    const ellipse = m({ ...s.topics.A1!, style: { shape: "ellipse" } }, 2);
    const diamond = m({ ...s.topics.A1!, style: { shape: "diamond" } }, 2);
    expect(ellipse.width).toBeGreaterThan(plain.width);
    expect(diamond.height).toBeGreaterThan(ellipse.height);
    // The text stays centred inside the bigger shape.
    expect(diamond.content.text.x + diamond.content.text.width / 2).toBeCloseTo(
      diamond.width / 2,
      0,
    );
  });
});
