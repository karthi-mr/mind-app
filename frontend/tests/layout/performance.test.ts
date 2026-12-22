/**
 * Phase 10 performance budget: a 2,000-topic map lays out quickly in every structure.
 * Budgets are generous (CI machines and jsdom are slow); they catch accidental
 * quadratic work, not small regressions.
 */
import { describe, expect, it } from "vitest";
import { layout } from "@/layout";
import { approxTextWidth, createMeasurer } from "@/layout/measure";
import { addChild, blankSheet } from "@/store/topicOps";
import type { SheetContent, StructureType } from "@/types/sheet";

/** 10 main topics × 10 subtopics × 19 leaves + root = 2,011 topics. */
export function twoThousandTopics(): SheetContent {
  const s = blankSheet();
  for (let a = 0; a < 10; a++) {
    const main = `m${a}`;
    addChild(s, s.rootTopicId, main, `Main topic ${a}`);
    for (let b = 0; b < 10; b++) {
      const sub = `${main}s${b}`;
      addChild(s, main, sub, `Subtopic ${a}.${b} with a few words`);
      for (let c = 0; c < 19; c++) addChild(s, sub, `${sub}l${c}`, `Leaf ${a}.${b}.${c}`);
    }
  }
  return s;
}

const STRUCTURES: StructureType[] = [
  "mindmap",
  "logic",
  "org",
  "tree",
  "brace",
  "timeline",
  "fishbone",
  "matrix",
  "treeTable",
];

describe("2,000-topic map", () => {
  const sheet = twoThousandTopics();

  it("has 2,011 topics", () => {
    expect(Object.keys(sheet.topics)).toHaveLength(2011);
  });

  it.each(STRUCTURES)("lays out as %s within budget", (type) => {
    const s: SheetContent = { ...sheet, structure: { type, variant: null } };
    const measure = createMeasurer(approxTextWidth);
    layout(s, measure); // warm-up (JIT, measurement cache)
    const start = performance.now();
    const r = layout(s, createMeasurer(approxTextWidth));
    const ms = performance.now() - start;
    console.info(`layout ${type}: ${ms.toFixed(1)} ms`);
    expect(r.boxes.size).toBe(2011);
    expect(ms).toBeLessThan(400);
  });
});
