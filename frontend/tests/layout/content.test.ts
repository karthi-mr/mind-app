import { describe, expect, it } from "vitest";
import { approxEquationSize } from "@/layout/equation";
import { approxTextWidth, createMeasurer } from "@/layout/measure";
import type { Box, TopicMeasure } from "@/layout/types";
import { addLabel, setNotes, toggleMarker } from "@/store/contentOps";
import type { Topic } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

const measure = () => createMeasurer(approxTextWidth, approxEquationSize);

function topic(extra: Partial<Topic> = {}): Topic {
  const s = sheetFrom({ A: {} });
  return { ...(s.topics.A as Topic), ...extra };
}

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const inside = (m: TopicMeasure, b: Box) =>
  b.x >= 0 && b.y >= 0 && b.x + b.width <= m.width + 0.5 && b.y + b.height <= m.height + 0.5;

function parts(m: TopicMeasure): Box[] {
  const c = m.content;
  return [
    c.text,
    ...c.markers,
    ...c.indicators,
    ...c.labels,
    ...(c.image ? [c.image] : []),
    ...(c.equation ? [c.equation] : []),
  ];
}

function expectTidy(m: TopicMeasure) {
  const all = parts(m);
  for (const b of all) expect(inside(m, b), JSON.stringify(b)).toBe(true);
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      expect(overlap(all[i] as Box, all[j] as Box), `${i} vs ${j}`).toBe(false);
    }
  }
}

describe("topic content layout", () => {
  it("a plain topic is just its text", () => {
    const m = measure()(topic(), 2);
    expect(m.content.markers).toEqual([]);
    expect(m.content.image).toBeNull();
    expect(m.content.text.x).toBe(m.padX);
  });

  it("puts markers before and indicators after the text, all inside the box", () => {
    const s = sheetFrom({ A: {} });
    toggleMarker(s, ["A"], "priority-1");
    toggleMarker(s, ["A"], "flag-green");
    setNotes(s, "A", { html: "<p>n</p>", text: "n" });
    const t = s.topics.A as Topic;
    t.hyperlink = { kind: "url", target: "https://example.com" };
    const m = measure()(t, 1);
    const [m1, m2] = m.content.markers;
    expect(m1 && m2 && m1.x < m2.x && m2.x < m.content.text.x).toBe(true);
    for (const ind of m.content.indicators) {
      expect(ind.x).toBeGreaterThanOrEqual(m.content.text.x + m.content.text.width);
    }
    expect(m.content.indicators.map((i) => i.kind)).toEqual(["notes", "link"]);
    expectTidy(m);
    expect(m.width).toBeGreaterThan(measure()(topic({ title: "A" }), 1).width);
  });

  it.each(["top", "bottom", "left", "right"] as const)(
    "places an image %s of the text",
    (placement) => {
      const m = measure()(
        topic({ image: { src: "https://x.test/i.png", width: 120, height: 80, placement } }),
        2,
      );
      const img = m.content.image as Box;
      const text = m.content.text;
      if (placement === "top") expect(img.y + img.height).toBeLessThanOrEqual(text.y);
      if (placement === "bottom") expect(img.y).toBeGreaterThanOrEqual(text.y + text.height);
      if (placement === "left") expect(img.x + img.width).toBeLessThanOrEqual(text.x);
      if (placement === "right") expect(img.x).toBeGreaterThanOrEqual(text.x + text.width);
      expect(m.width).toBeGreaterThanOrEqual(120);
      expect(m.height).toBeGreaterThanOrEqual(80);
      expectTidy(m);
    },
  );

  it("flows many labels into rows under the content", () => {
    const s = sheetFrom({ A: {} });
    for (const l of [
      "alpha",
      "beta",
      "gamma",
      "delta",
      "epsilon",
      "zeta",
      "eta",
      "theta",
      "iota",
    ]) {
      addLabel(s, ["A"], l);
    }
    const m = measure()(s.topics.A as Topic, 2);
    const rows = new Set(m.content.labels.map((l) => l.y));
    expect(rows.size).toBeGreaterThan(1);
    for (const l of m.content.labels) expect(l.y).toBeGreaterThan(m.content.text.y);
    expectTidy(m);
  });

  it("renders an equation below the text, or flags invalid LaTeX", () => {
    const ok = measure()(topic({ equation: "\\frac{a}{b}" }), 2);
    expect(ok.content.equation?.html).toContain("katex");
    expect(ok.content.equation?.error).toBeNull();
    expectTidy(ok);
    const bad = measure()(topic({ equation: "\\frac{a" }), 2);
    expect(bad.content.equation?.error).toBeTruthy();
  });

  it("measures again when content changes (cache key covers it)", () => {
    const fn = measure();
    const a = fn(topic(), 2);
    const b = fn(topic({ markers: ["symbol-check"] }), 2);
    expect(b.width).toBeGreaterThan(a.width);
    expect(fn(topic(), 2)).toBe(a);
  });
});
