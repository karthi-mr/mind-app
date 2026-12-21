import { describe, expect, it } from "vitest";
import { indent, outlineRows, shift } from "@/features/views/outlineOps";
import type { Topic } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

describe("outline", () => {
  it("lists visible topics with depth, hiding collapsed children", () => {
    const s = sheetFrom({ A: { A1: {} }, B: { B1: {} } });
    (s.topics.B as Topic).collapsed = true;
    expect(outlineRows(s).map((r) => `${r.id}:${r.depth}`)).toEqual([
      `${s.rootTopicId}:0`,
      "A:1",
      "A1:2",
      "B:1",
    ]);
  });

  it("indents under the previous sibling and refuses the first child", () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    expect(indent(s, "A")).toBe(false);
    expect(indent(s, "B")).toBe(true);
    expect(s.topics.A?.children).toEqual(["A1", "B"]);
    expect(s.topics.B?.parentId).toBe("A");
  });

  it("moves a topic among its siblings", () => {
    const s = sheetFrom({ A: {}, B: {}, C: {} });
    expect(shift(s, "C", -1)).toBe(true);
    expect(s.topics[s.rootTopicId]?.children).toEqual(["A", "C", "B"]);
    expect(shift(s, "A", -1)).toBe(false);
  });
});
