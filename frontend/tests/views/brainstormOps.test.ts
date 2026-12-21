import { describe, expect, it } from "vitest";
import * as bs from "@/features/views/brainstormOps";
import { sheetFrom } from "../fixtures";

let n = 0;
const ids = () => `t${n++}`;

describe("brainstorm board", () => {
  it("adds trimmed ideas, ignoring blanks and unknown groups", () => {
    const s = sheetFrom({});
    expect(bs.addIdea(s, "   ")).toBeNull();
    bs.addIdea(s, "  Fast food  ", "nope", "i1");
    expect(s.brainstorm?.ideas).toEqual([{ id: "i1", text: "Fast food", groupId: null }]);
  });

  it("moves ideas between groups and back when a group is deleted", () => {
    const s = sheetFrom({});
    const g = bs.addGroup(s, "Food", "g1");
    bs.addIdea(s, "a", null, "a");
    bs.addIdea(s, "b", null, "b");
    bs.moveIdea(s, "b", g);
    bs.moveIdea(s, "a", g, "b");
    expect(s.brainstorm?.ideas.map((i) => `${i.id}:${i.groupId}`)).toEqual(["a:g1", "b:g1"]);
    bs.removeGroup(s, g);
    expect(s.brainstorm?.groups).toEqual([]);
    expect(s.brainstorm?.ideas.every((i) => i.groupId === null)).toBe(true);
  });

  it("turns groups into branches and ungrouped ideas into main topics", () => {
    const s = sheetFrom({ Existing: {} });
    bs.addGroup(s, "Food", "g1");
    bs.addGroup(s, "Empty", "g2");
    bs.addIdea(s, "Pizza", "g1", "i1");
    bs.addIdea(s, "Soup", "g1", "i2");
    bs.addIdea(s, "Loose", null, "i3");
    const made = bs.groupsToBranches(s, ["g1", "g2"], ids);
    expect(made.length).toBe(2);
    const food = s.topics[made[0] as string];
    expect(food?.title).toBe("Food");
    expect(food?.children.map((c) => s.topics[c]?.title)).toEqual(["Pizza", "Soup"]);
    expect(s.brainstorm?.groups).toEqual([]);
    expect(s.brainstorm?.ideas.map((i) => i.id)).toEqual(["i3"]);
    const loose = bs.ungroupedToTopics(s, ids);
    expect(s.topics[loose[0] as string]?.title).toBe("Loose");
    expect(s.topics[s.rootTopicId]?.children.length).toBe(4);
    expect(s.brainstorm?.ideas).toEqual([]);
  });
});
