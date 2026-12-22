import { describe, expect, it } from "vitest";
import { mergeIdList, mergeSheets, repairSheet } from "@/features/live/merge";
import { addBoundary, addRelationship } from "@/store/extrasOps";
import { addChild, moveTopic, removeTopics, setTitle } from "@/store/topicOps";
import type { SheetContent } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

const ROOT = "t_root";
const clone = (s: SheetContent) => structuredClone(s);

/** The server's tree rules, checked the same way (see check_tree_integrity). */
function assertValid(s: SheetContent) {
  const detached = [
    s.rootTopicId,
    ...s.floatingTopicIds,
    ...s.summaries.map((x) => x.topicId),
    ...s.callouts.map((x) => x.calloutTopicId),
  ];
  const seen = new Set<string>();
  const stack = [...detached];
  while (stack.length) {
    const id = stack.pop() as string;
    expect(seen.has(id), `${id} twice`).toBe(false);
    seen.add(id);
    for (const c of s.topics[id]?.children ?? []) {
      expect(s.topics[c]?.parentId, `${c} parent`).toBe(id);
      stack.push(c);
    }
  }
  expect([...seen].sort()).toEqual(Object.keys(s.topics).sort());
  for (const r of s.relationships) {
    expect(s.topics[r.from] && s.topics[r.to]).toBeTruthy();
  }
  for (const g of [...s.boundaries, ...s.summaries]) {
    const n = s.topics[g.parentId]?.children.length ?? 0;
    expect(g.range[0] >= 0 && g.range[0] <= g.range[1] && g.range[1] < n).toBe(true);
  }
}

describe("mergeIdList", () => {
  it("keeps both sides' additions and removals", () => {
    expect(mergeIdList(["a", "b", "c"], ["a", "x", "b", "c"], ["a", "b", "c", "y"])).toEqual([
      "a",
      "x",
      "b",
      "c",
      "y",
    ]);
    expect(mergeIdList(["a", "b", "c"], ["a", "c"], ["a", "b", "c", "y"])).toEqual(["a", "c", "y"]);
    expect(mergeIdList(["a", "b"], ["b", "a"], ["a", "b"])).toEqual(["b", "a"]);
  });
});

describe("mergeSheets", () => {
  const base = sheetFrom({ A: { A1: {} }, B: {}, C: {} }, "Trip");

  it("keeps edits to different topics and different fields", () => {
    const local = clone(base);
    setTitle(local, "A", "Alpha");
    const remote = clone(base);
    setTitle(remote, "B", "Beta");
    (remote.topics.A as { collapsed: boolean }).collapsed = true;
    const merged = mergeSheets(base, local, remote);
    expect(merged.topics.A?.title).toBe("Alpha");
    expect(merged.topics.A?.collapsed).toBe(true);
    expect(merged.topics.B?.title).toBe("Beta");
    assertValid(merged);
  });

  it("prefers this tab's value when both changed the same field", () => {
    const local = clone(base);
    setTitle(local, "A", "Mine");
    const remote = clone(base);
    setTitle(remote, "A", "Theirs");
    expect(mergeSheets(base, local, remote).topics.A?.title).toBe("Mine");
  });

  it("keeps topics both sides added under the same parent", () => {
    const local = clone(base);
    addChild(local, ROOT, "L1", "Local idea");
    const remote = clone(base);
    addChild(remote, ROOT, "R1", "Remote idea");
    const merged = mergeSheets(base, local, remote);
    // Ours goes right after the topic it follows here (C); theirs keeps its place.
    expect(merged.topics[ROOT]?.children).toEqual(["A", "B", "C", "L1", "R1"]);
    assertValid(merged);
  });

  it("moves new work out of a branch someone else deleted", () => {
    const local = clone(base);
    addChild(local, "A1", "New", "Added under A1");
    const remote = clone(base);
    removeTopics(remote, ["A"]);
    const merged = mergeSheets(base, local, remote);
    expect(merged.topics.A).toBeUndefined();
    expect(merged.topics.A1).toBeUndefined();
    expect(merged.topics.New?.parentId).toBe(ROOT);
    assertValid(merged);
  });

  it("resolves a topic moved differently on each side without a cycle", () => {
    const local = clone(base);
    moveTopic(local, "A", "B");
    const remote = clone(base);
    moveTopic(remote, "B", "A");
    const merged = mergeSheets(base, local, remote);
    assertValid(merged);
  });

  it("drops relationships and fixes boundaries that lost their topics", () => {
    const withExtras = clone(base);
    addRelationship(withExtras, "B", "C", "r1");
    addBoundary(withExtras, ["B", "C"], "b1");
    const local = clone(withExtras);
    setTitle(local, "A", "Still here");
    const remote = clone(withExtras);
    removeTopics(remote, ["C"]);
    const merged = mergeSheets(withExtras, local, remote);
    expect(merged.relationships).toEqual([]);
    expect(merged.boundaries[0]?.range).toEqual([1, 1]);
    assertValid(merged);
  });

  it("is the remote sheet when this tab changed nothing", () => {
    const remote = clone(base);
    setTitle(remote, "C", "Gamma");
    expect(mergeSheets(base, clone(base), remote)).toBe(remote);
  });
});

describe("repairSheet", () => {
  it("re-links children to match parentIds and reattaches orphans", () => {
    const s = clone(sheetFrom({ A: {}, B: {} }));
    (s.topics.A as { parentId: string | null }).parentId = "gone";
    (s.topics[ROOT] as { children: string[] }).children.push("B", "ghost");
    const fixed = repairSheet(s);
    expect(fixed.topics[ROOT]?.children).toEqual(["A", "B"]);
    assertValid(fixed);
  });
});
