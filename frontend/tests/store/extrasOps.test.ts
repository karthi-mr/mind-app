import { describe, expect, it } from "vitest";
import {
  addBoundary,
  addCallout,
  addRelationship,
  addSummary,
  isDetachedExtra,
  removeItem,
  siblingRange,
  updateRelationship,
} from "@/store/extrasOps";
import { detachTopic, moveTopic, removeTopics } from "@/store/topicOps";
import { sheetFrom } from "../fixtures";

const sheet = () => sheetFrom({ A: { A1: {}, A2: {}, A3: {} }, B: {} });

describe("sibling ranges", () => {
  it("accepts one topic or siblings, and refuses mixed parents or the root", () => {
    const s = sheet();
    expect(siblingRange(s, ["A3", "A1"])).toEqual(["A", 0, 2]);
    expect(siblingRange(s, ["B"])).toEqual(["t_root", 1, 1]);
    expect(siblingRange(s, ["A1", "B"])).toBeNull();
    expect(siblingRange(s, ["t_root"])).toBeNull();
    // A topic and its own child count as the topic.
    expect(siblingRange(s, ["A", "A1"])).toEqual(["t_root", 0, 0]);
  });
});

describe("relationships and boundaries", () => {
  it("adds, edits and removes", () => {
    const s = sheet();
    expect(addRelationship(s, "A1", "A1")).toBeNull();
    const id = addRelationship(s, "A1", "B") as string;
    updateRelationship(s, id, { label: "needs", style: { color: "#ff0000", arrowStart: true } });
    updateRelationship(s, id, {
      style: { arrowStart: undefined },
      controlPoints: [{ x: 1.4, y: 2.6 }],
    });
    expect(s.relationships[0]).toMatchObject({
      label: "needs",
      style: { color: "#ff0000" },
      controlPoints: [{ x: 1, y: 3 }],
    });
    const b = addBoundary(s, ["A1", "A2"]) as string;
    expect(s.boundaries[0]).toMatchObject({ parentId: "A", range: [0, 1] });
    removeItem(s, "relationship", id);
    removeItem(s, "boundary", b);
    expect(s.relationships).toEqual([]);
    expect(s.boundaries).toEqual([]);
  });

  it("drops relationships to deleted topics", () => {
    const s = sheet();
    addRelationship(s, "A1", "B");
    removeTopics(s, ["A"]);
    expect(s.relationships).toEqual([]);
  });
});

describe("summaries and callouts", () => {
  it("creates detached topics that go away with their record", () => {
    const s = sheet();
    const sum = addSummary(s, ["A1", "A2"]) as string;
    const call = addCallout(s, "B") as string;
    expect(isDetachedExtra(s, sum)).toBe(true);
    expect(s.topics[call]?.parentId).toBeNull();
    expect(addCallout(s, call)).toBeNull(); // no callouts on callouts

    // Deleting a summary topic removes the summary; selection goes back to the parent.
    expect(removeTopics(s, [sum])).toBe("A");
    expect(s.summaries).toEqual([]);
    // Deleting the host takes its callout bubble with it.
    removeTopics(s, ["B"]);
    expect(s.callouts).toEqual([]);
    expect(s.topics[call]).toBeUndefined();
  });

  it("keeps ranges valid when topics move away", () => {
    const s = sheet();
    addBoundary(s, ["A2", "A3"]);
    const sum = addSummary(s, ["A1", "A2", "A3"]) as string;
    moveTopic(s, "A3", "B");
    expect(s.boundaries[0]?.range).toEqual([1, 1]);
    expect(s.summaries[0]?.range).toEqual([0, 1]);
    detachTopic(s, "A1", { x: 0, y: 0 });
    detachTopic(s, "A2", { x: 0, y: 0 });
    // No children left under A: both groups are gone, with the summary topic.
    expect(s.boundaries).toEqual([]);
    expect(s.summaries).toEqual([]);
    expect(s.topics[sum]).toBeUndefined();
  });
});
