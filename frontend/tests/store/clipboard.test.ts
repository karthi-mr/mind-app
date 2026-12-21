import { describe, expect, it } from "vitest";
import {
  duplicateTopics,
  extractSubtree,
  insertClip,
  parseTextOutline,
  toTextOutline,
  type ClipNode,
} from "@/store/clipboard";
import { sheetFrom } from "../fixtures";

const titles = (nodes: ClipNode[]): unknown =>
  nodes.map((n) => (n.children.length ? { [n.props.title]: titles(n.children) } : n.props.title));

describe("text outlines", () => {
  it("parses indentation into a tree", () => {
    const text = "Plan\n  Goals\n    Ship\n  Risks\nNotes";
    expect(titles(parseTextOutline(text))).toEqual([
      { Plan: [{ Goals: ["Ship"] }, "Risks"] },
      "Notes",
    ]);
  });

  it("handles tabs, bullets, numbers and blank lines", () => {
    const text = "- One\n\t- Two\n\n\t\t1. Three\n* Four\r\n";
    expect(titles(parseTextOutline(text))).toEqual([{ One: [{ Two: ["Three"] }] }, "Four"]);
  });

  it("nests list items under Markdown headings", () => {
    const text = "# Book\n## Part 1\n- idea\n## Part 2";
    expect(titles(parseTextOutline(text))).toEqual([{ Book: [{ "Part 1": ["idea"] }, "Part 2"] }]);
  });

  it("returns nothing for blank text", () => {
    expect(parseTextOutline("  \n\n")).toEqual([]);
  });

  it("writes the selection as a tab-indented outline", () => {
    const s = sheetFrom({ A: { A1: { x: {} } }, B: {} });
    expect(toTextOutline(s, ["A", "x", "B"])).toBe("A\n\tA1\n\t\tx\nB");
  });
});

describe("subtree copy", () => {
  it("round-trips a subtree with its properties under new ids", () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    (s.topics.A1 as { labels: string[] }).labels = ["urgent"];
    const clip = extractSubtree(s, "A");
    let n = 0;
    const newId = insertClip(s, "B", clip, undefined, () => `copy${n++}`);
    expect(newId).toBe("copy0");
    expect(s.topics.B?.children).toEqual(["copy0"]);
    expect(s.topics.copy0?.children).toEqual(["copy1"]);
    expect(s.topics.copy1?.labels).toEqual(["urgent"]);
    expect(s.topics.copy1?.parentId).toBe("copy0");
  });

  it("duplicates next to the original and skips the root", () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    const copies = duplicateTopics(s, ["A", "A1", "t_root"]);
    expect(copies).toHaveLength(1);
    expect(s.topics.t_root?.children[1]).toBe(copies[0]);
    expect(s.topics[copies[0] as string]?.title).toBe("A");
  });
});
