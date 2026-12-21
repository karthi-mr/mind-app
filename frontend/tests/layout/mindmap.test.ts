import { describe, expect, it } from "vitest";
import { layout, type Box, type LayoutResult } from "@/layout";
import { approxTextWidth, createMeasurer, wrapText } from "@/layout/measure";
import { splitSides } from "@/layout/mindmap";
import type { Topic } from "@/types/sheet";
import { bigSheet, sheetFrom } from "../fixtures";

const measure = () => createMeasurer(approxTextWidth);

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function findOverlap(result: LayoutResult): [string, string] | null {
  const entries = [...result.boxes.entries()].sort((a, b) => a[1].x - b[1].x);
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

describe("mind map layout", () => {
  it("centres the root and puts main topics on both sides", () => {
    const s = sheetFrom({ A: {}, B: {}, C: {}, D: {} });
    const r = layout(s, measure());
    const root = r.boxes.get("t_root") as Box;
    expect(root.x + root.width / 2).toBeCloseTo(0);
    expect(root.y + root.height / 2).toBeCloseTo(0);
    expect(r.directions.get("A")).toBe("right");
    expect(r.directions.get("D")).toBe("left");
    for (const id of ["A", "B"])
      expect((r.boxes.get(id) as Box).x).toBeGreaterThan(root.x + root.width);
    for (const id of ["C", "D"]) {
      const b = r.boxes.get(id) as Box;
      expect(b.x + b.width).toBeLessThan(root.x);
    }
  });

  it("keeps siblings in order top to bottom", () => {
    const s = sheetFrom({ A: { A1: {}, A2: {}, A3: {} } });
    const r = layout(s, measure());
    const ys = ["A1", "A2", "A3"].map((id) => (r.boxes.get(id) as Box).y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  });

  it("produces no overlapping topics on a large map", () => {
    const s = bigSheet(5, 4); // 780 topics
    const r = layout(s, measure());
    expect(r.boxes.size).toBe(Object.keys(s.topics).length);
    expect(findOverlap(r)).toBeNull();
  });

  it("is deterministic", () => {
    const s = bigSheet(3, 3);
    const a = layout(s, measure());
    const b = layout(s, measure());
    expect([...a.boxes.entries()]).toEqual([...b.boxes.entries()]);
    expect(a.connectors).toEqual(b.connectors);
  });

  it("hides the descendants of collapsed topics", () => {
    const s = sheetFrom({ A: { A1: { A1a: {} } }, B: {} });
    (s.topics.A as { collapsed: boolean }).collapsed = true;
    const r = layout(s, measure());
    expect(r.boxes.has("A")).toBe(true);
    expect(r.boxes.has("A1")).toBe(false);
    expect(r.boxes.has("A1a")).toBe(false);
    expect(r.connectors.map((c) => c.to).sort()).toEqual(["A", "B"]);
  });

  it("draws one connector per visible edge", () => {
    const s = sheetFrom({ A: { A1: {}, A2: {} }, B: { B1: {} } });
    const r = layout(s, measure());
    expect(r.connectors).toHaveLength(5);
    for (const c of r.connectors) expect(c.path).toMatch(/^M[-\d.]+,[-\d.]+ C/);
  });

  it("respects the sibling gap", () => {
    const s = sheetFrom({ A: { A1: {}, A2: {} } });
    const r = layout(s, measure(), { siblingGap: 50, levelGap: 36, rootGap: 64 });
    const a1 = r.boxes.get("A1") as Box;
    const a2 = r.boxes.get("A2") as Box;
    expect(a2.y - (a1.y + a1.height)).toBeGreaterThanOrEqual(50);
  });

  it("lays out floating topics from their position", () => {
    const s = sheetFrom({ A: {} });
    s.topics.F = {
      ...(s.topics.A as Topic),
      id: "F",
      title: "F",
      parentId: null,
      isFloating: true,
      position: { x: 500, y: 300 },
    };
    s.floatingTopicIds = ["F"];
    const r = layout(s, measure());
    const f = r.boxes.get("F") as Box;
    expect(f.x).toBe(500);
    expect(f.y + f.height / 2).toBeCloseTo(300);
  });

  it("includes every visible topic in the bounds", () => {
    const r = layout(bigSheet(3, 2), measure());
    for (const b of r.boxes.values()) {
      expect(b.x).toBeGreaterThanOrEqual(r.bounds.x);
      expect(b.y + b.height).toBeLessThanOrEqual(r.bounds.y + r.bounds.height + 1e-6);
    }
  });
});

describe("side split variants", () => {
  const ids = ["a", "b", "c", "d"];
  const ext = [10, 10, 10, 10];
  it("balanced keeps both sides top to bottom", () => {
    expect(splitSides(ids, ext, "balanced")).toEqual({ right: ["a", "b"], left: ["c", "d"] });
  });
  it("clockwise runs back up the left side", () => {
    expect(splitSides(ids, ext, "clockwise")).toEqual({ right: ["a", "b"], left: ["d", "c"] });
  });
  it("anticlockwise starts on the left", () => {
    expect(splitSides(ids, ext, "anticlockwise")).toEqual({ left: ["a", "b"], right: ["d", "c"] });
  });
  it("balances by height, not count", () => {
    expect(splitSides(ids, [100, 10, 10, 10], "balanced").right).toEqual(["a"]);
  });
});

describe("text measurement", () => {
  const w = (s: string) => s.length * 10;
  it("wraps words at the width", () => {
    expect(wrapText("one two three", 75, w)).toEqual(["one two", "three"]);
  });
  it("breaks words longer than a line", () => {
    expect(wrapText("abcdefghij", 40, w)).toEqual(["abcd", "efgh", "ij"]);
  });
  it("keeps manual line breaks", () => {
    expect(wrapText("a\nb", 100, w)).toEqual(["a", "b"]);
  });
  it("caches measurements by text and style", () => {
    let calls = 0;
    const m = createMeasurer((t) => {
      calls++;
      return t.length * 8;
    });
    const s = sheetFrom({ A: {} });
    const first = m(s.topics.A as never, 1);
    const callsAfterFirst = calls;
    expect(m(s.topics.A as never, 1)).toBe(first);
    expect(calls).toBe(callsAfterFirst);
  });
  it("uses a manual width when set", () => {
    const s = sheetFrom({ A: {} });
    const topic = {
      ...(s.topics.A as never as object),
      title: "a long title that wraps",
      style: { width: 100 },
    };
    const result = createMeasurer(approxTextWidth)(topic as never, 2);
    expect(result.width).toBe(100 + result.padX * 2);
    expect(result.lines.length).toBeGreaterThan(1);
  });
});
