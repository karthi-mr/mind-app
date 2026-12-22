import { describe, expect, it } from "vitest";
import {
  addWait,
  blockersOf,
  pushFollowers,
  removeWait,
  waitsFor,
  wouldLoop,
} from "@/store/taskLinks";
import { sheetFrom } from "../fixtures";

/** A (5–6 Jan) → B (7–8) → C (9–9), all linked. */
function chain() {
  const s = sheetFrom({ A: {}, B: {}, C: {}, Plain: {} });
  s.topics["A"]!.task = { done: false, start: "2026-01-05", due: "2026-01-06" };
  s.topics["B"]!.task = { done: false, start: "2026-01-07", due: "2026-01-08" };
  s.topics["C"]!.task = { done: false, due: "2026-01-09" };
  addWait(s, "B", "A");
  addWait(s, "C", "B");
  return s;
}

describe("task links", () => {
  it("refuses links that would go round in a loop, repeats and topics that aren't tasks", () => {
    const s = chain();
    expect(wouldLoop(s, "A", "C")).toBe(true);
    expect(addWait(s, "A", "C")).toBe(false);
    expect(addWait(s, "A", "A")).toBe(false);
    expect(addWait(s, "B", "A")).toBe(false);
    expect(addWait(s, "B", "Plain")).toBe(false);
    expect(addWait(s, "C", "A")).toBe(true);
  });

  it("knows what is still blocking a task", () => {
    const s = chain();
    expect(blockersOf(s, "B")).toEqual(["A"]);
    s.topics["A"]!.task!.done = true;
    expect(blockersOf(s, "B")).toEqual([]);
    expect(waitsFor(s, "B")).toEqual(["A"]);
    delete s.topics["A"];
    expect(waitsFor(s, "B")).toEqual([]);
    removeWait(s, "C", "B");
    expect(waitsFor(s, "C")).toEqual([]);
  });

  it("moves waiting tasks along, keeping their length", () => {
    const s = chain();
    s.topics["A"]!.task!.due = "2026-01-10";
    expect(pushFollowers(s, "A")).toEqual(["B", "C"]);
    expect(s.topics["B"]!.task).toMatchObject({ start: "2026-01-11", due: "2026-01-12" });
    expect(s.topics["C"]!.task!.due).toBe("2026-01-13");
  });

  it("never moves tasks earlier, and leaves done ones alone", () => {
    const s = chain();
    s.topics["A"]!.task!.due = "2026-01-05";
    expect(pushFollowers(s, "A")).toEqual([]);
    s.topics["A"]!.task!.due = "2026-02-01";
    s.topics["B"]!.task!.done = true;
    pushFollowers(s, "A");
    expect(s.topics["B"]!.task!.start).toBe("2026-01-07");
  });

  it("waits for the later of two, and survives a loop made by two people at once", () => {
    const s = chain();
    addWait(s, "C", "A");
    s.topics["A"]!.task!.due = "2026-01-20";
    pushFollowers(s, "A");
    expect(s.topics["C"]!.task!.due).toBe("2026-01-23");
    s.topics["A"]!.task!.after = ["C"];
    expect(() => pushFollowers(s, "A")).not.toThrow();
  });
});
