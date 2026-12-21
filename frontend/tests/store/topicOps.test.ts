import { describe, expect, it } from "vitest";
import * as ops from "@/store/topicOps";
import type { SheetContent } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

const kids = (s: SheetContent, id: string) => s.topics[id]?.children;

/** Same invariants the backend enforces. */
function assertConsistent(s: SheetContent): void {
  const seen = new Set<string>();
  const walk = (id: string) => {
    expect(seen.has(id)).toBe(false);
    seen.add(id);
    for (const c of s.topics[id]?.children ?? []) {
      expect(s.topics[c]?.parentId).toBe(id);
      walk(c);
    }
  };
  walk(s.rootTopicId);
  s.floatingTopicIds.forEach(walk);
  expect(seen.size).toBe(Object.keys(s.topics).length);
}

describe("topic operations", () => {
  it("adds children and siblings in the right place", () => {
    const s = sheetFrom({ A: { A1: {}, A2: {} } });
    ops.addSibling(s, "A1", "X", "after", "X");
    ops.addSibling(s, "A1", "Y", "before", "Y");
    expect(kids(s, "A")).toEqual(["Y", "A1", "X", "A2"]);
    ops.addSibling(s, "t_root", "M");
    expect(kids(s, "t_root")).toEqual(["A", "M"]);
    expect(s.topics.M?.title).toBe("Main Topic");
    assertConsistent(s);
  });

  it("expands a collapsed parent when adding a child", () => {
    const s = sheetFrom({ A: { A1: {} } });
    ops.setCollapsed(s, "A", true);
    ops.addChild(s, "A", "N");
    expect(s.topics.A?.collapsed).toBe(false);
  });

  it("inserts a parent between a topic and its parent", () => {
    const s = sheetFrom({ A: { A1: {}, A2: {} } });
    expect(ops.insertParent(s, "A2", "P")).toBe(true);
    expect(kids(s, "A")).toEqual(["A1", "P"]);
    expect(kids(s, "P")).toEqual(["A2"]);
    expect(ops.insertParent(s, "t_root", "Q")).toBe(false);
    assertConsistent(s);
  });

  it("promotes a topic to follow its parent", () => {
    const s = sheetFrom({ A: { A1: { A1a: {} } }, B: {} });
    expect(ops.promote(s, "A1a")).toBe(true);
    expect(kids(s, "A")).toEqual(["A1", "A1a"]);
    expect(ops.promote(s, "A")).toBe(false); // main topics have nowhere to go
    assertConsistent(s);
  });

  it("moves topics and refuses cycles", () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    expect(ops.moveTopic(s, "A", "A1")).toBe(false);
    expect(ops.moveTopic(s, "t_root", "B")).toBe(false);
    expect(ops.moveTopic(s, "A1", "B")).toBe(true);
    expect(kids(s, "B")).toEqual(["A1"]);
    assertConsistent(s);
  });

  it("reorders within the same parent", () => {
    const s = sheetFrom({ A: {}, B: {}, C: {} });
    ops.moveTopic(s, "A", "t_root", 3); // drop after C
    expect(kids(s, "t_root")).toEqual(["B", "C", "A"]);
    ops.moveTopic(s, "A", "t_root", 0);
    expect(kids(s, "t_root")).toEqual(["A", "B", "C"]);
  });

  it("removes subtrees and picks the next selection", () => {
    const s = sheetFrom({ A: { A1: {}, A2: {}, A3: {} }, B: {} });
    expect(ops.removeTopics(s, ["A2"])).toBe("A3");
    expect(ops.removeTopics(s, ["A3"])).toBe("A1");
    expect(ops.removeTopics(s, ["A1"])).toBe("A");
    expect(ops.removeTopics(s, ["A", "t_root"])).toBe("B");
    expect(Object.keys(s.topics).sort()).toEqual(["B", "t_root"]);
    assertConsistent(s);
  });

  it("drops relationships and groups that referenced removed topics", () => {
    const s = sheetFrom({ A: { A1: {}, A2: {} }, B: {} });
    s.relationships.push({ id: "r", from: "A1", to: "B", label: "", controlPoints: [], style: {} });
    s.boundaries.push({ id: "b", parentId: "A", range: [0, 1], title: "", style: {} });
    ops.removeTopics(s, ["A2"]);
    expect(s.boundaries[0]?.range).toEqual([0, 0]);
    ops.removeTopics(s, ["A1"]);
    expect(s.relationships).toEqual([]);
    expect(s.boundaries).toEqual([]);
  });

  it("collapses all branches but never the root", () => {
    const s = sheetFrom({ A: { A1: { x: {} } }, B: {} });
    ops.setAllCollapsed(s, true);
    expect(s.topics.t_root?.collapsed).toBe(false);
    expect(s.topics.A?.collapsed).toBe(true);
    expect(s.topics.A1?.collapsed).toBe(true);
    ops.setAllCollapsed(s, false);
    expect(s.topics.A1?.collapsed).toBe(false);
  });

  it("expands to a level", () => {
    const s = sheetFrom({ A: { A1: { x: {} } } });
    ops.expandToLevel(s, 2);
    expect(s.topics.t_root?.collapsed).toBe(false);
    expect(s.topics.A?.collapsed).toBe(false);
    expect(s.topics.A1?.collapsed).toBe(true);
  });

  it("knows depths, ancestry and top-level selections", () => {
    const s = sheetFrom({ A: { A1: { x: {} } }, B: {} });
    expect(ops.depthOf(s, "x")).toBe(3);
    expect(ops.isAncestorOrSelf(s, "A", "x")).toBe(true);
    expect(ops.isAncestorOrSelf(s, "B", "x")).toBe(false);
    expect(ops.topLevelOnly(s, ["x", "A", "B"])).toEqual(["A", "B"]);
    expect(ops.subtreeIds(s, "A")).toEqual(["A", "A1", "x"]);
  });

  it("makes unique ids", () => {
    const ids = new Set(Array.from({ length: 1000 }, ops.newTopicId));
    expect(ids.size).toBe(1000);
  });
});
