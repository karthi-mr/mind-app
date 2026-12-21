import { describe, expect, it } from "vitest";
import { layout } from "@/layout";
import { createMeasurer } from "@/layout";
import {
  effectiveSlides,
  fitViewport,
  generateSlides,
  moveSlide,
  slideFocus,
  stepSlide,
} from "@/features/views/pitch";
import type { PitchSlide, Topic } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

let n = 0;
const ids = () => `s${n++}`;

describe("pitch slides", () => {
  it("walks the tree: overview, each main branch, then subtopics that have subtopics", () => {
    const s = sheetFrom({ A: { A1: { x: {} }, A2: {} }, B: { B1: { y: {} } } });
    const slides = generateSlides(s, ids);
    expect(slides.map((x) => x.topicId)).toEqual([s.rootTopicId, "A", "A1", "B", "B1"]);
    (s.topics.A as Topic).collapsed = true;
    expect(generateSlides(s, ids).map((x) => x.topicId)).toEqual([s.rootTopicId, "A", "B", "B1"]);
  });

  it("uses saved slides that still exist, else generates", () => {
    const s = sheetFrom({ A: {}, B: {} });
    expect(effectiveSlides(s).length).toBe(3);
    s.pitch.slides = [
      { id: "1", topicId: "B", hidden: false },
      { id: "2", topicId: "gone", hidden: false },
    ];
    expect(effectiveSlides(s).map((x) => x.topicId)).toEqual(["B"]);
  });

  it("steps over hidden slides and reorders", () => {
    const slides: PitchSlide[] = [
      { id: "a", topicId: "a", hidden: false },
      { id: "b", topicId: "b", hidden: true },
      { id: "c", topicId: "c", hidden: false },
    ];
    expect(stepSlide(slides, 0, 1)).toBe(2);
    expect(stepSlide(slides, 2, -1)).toBe(0);
    expect(stepSlide(slides, 2, 1)).toBe(2);
    expect(moveSlide(slides, 2, -1).map((s) => s.id)).toEqual(["a", "c", "b"]);
    expect(moveSlide(slides, 0, -1)).toBe(slides);
  });

  it("frames a branch and dims everything else", () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    const r = layout(s, createMeasurer());
    const focus = slideFocus(s, r, "A");
    expect(focus.ids).toEqual(new Set(["A", "A1"]));
    const a = r.boxes.get("A");
    expect(focus.bounds.x).toBe(Math.min(a?.x ?? 0, r.boxes.get("A1")?.x ?? 0));
    expect(slideFocus(s, r, s.rootTopicId)).toEqual({ ids: null, bounds: r.bounds });
  });

  it("fits bounds in the stage without zooming in too far", () => {
    const v = fitViewport({ x: 0, y: 0, width: 100, height: 50 }, { width: 1000, height: 600 });
    expect(v.k).toBe(2);
    expect(v.x + 50 * v.k).toBe(500);
    const big = fitViewport(
      { x: -500, y: -250, width: 2000, height: 1000 },
      { width: 1000, height: 600 },
      0,
    );
    expect(big.k).toBe(0.5);
  });
});
