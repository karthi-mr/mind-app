import { describe, expect, it } from "vitest";
import {
  drilledSheet,
  filterMatches,
  findMatches,
  pathTo,
  replaceAll,
  replaceInTopic,
  topicsInOrder,
  usedMarkersAndLabels,
} from "@/features/views/search";
import type { Topic } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

const sheet = () => {
  const s = sheetFrom({ Plan: { "Plan budget": {}, Hire: {} }, Build: { Backend: {} } }, "Project");
  (s.topics.Hire as Topic).labels = ["plan", "people"];
  (s.topics.Backend as Topic).notes = { html: "<p>plan the API</p>", text: "plan the API" };
  (s.topics.Build as Topic).markers = ["priority-1"];
  return s;
};

describe("find", () => {
  it("matches titles, labels and notes in map order, case-insensitively by default", () => {
    expect(findMatches(sheet(), "plan", false)).toEqual(["Plan", "Plan budget", "Hire", "Backend"]);
    expect(findMatches(sheet(), "Plan", true)).toEqual(["Plan", "Plan budget"]);
    expect(findMatches(sheet(), "", false)).toEqual([]);
  });

  it("treats the query as plain text, not a pattern", () => {
    const s = sheet();
    (s.topics.Hire as Topic).title = "Hire (2x)";
    expect(findMatches(s, "(2x)", false)).toEqual(["Hire"]);
    expect(findMatches(s, ".*", false)).toEqual([]);
  });

  it("includes floating, summary and callout topics after the tree", () => {
    const s = sheetFrom({ A: {} });
    s.topics.F = {
      ...(s.topics.A as Topic),
      id: "F",
      title: "F",
      parentId: null,
      isFloating: true,
    };
    s.floatingTopicIds = ["F"];
    expect(topicsInOrder(s)).toEqual([s.rootTopicId, "A", "F"]);
  });
});

describe("replace", () => {
  it("replaces in titles and labels, keeping labels unique", () => {
    const t = sheet().topics.Hire as Topic;
    t.labels = ["plan", "Plan", "people"];
    expect(replaceInTopic(t, "plan", "goal", false)).toBe(2);
    expect(t.labels).toEqual(["goal", "people"]);
  });

  it("replaces everywhere and counts, leaving notes untouched", () => {
    const s = sheet();
    expect(replaceAll(s, "plan", "Scope", false)).toBe(3);
    expect(s.topics.Plan?.title).toBe("Scope");
    expect(s.topics["Plan budget"]?.title).toBe("Scope budget");
    expect(s.topics.Backend?.notes?.text).toBe("plan the API");
  });
});

describe("filters", () => {
  it("lists used markers and labels and matches either", () => {
    const s = sheet();
    expect(usedMarkersAndLabels(s)).toEqual({
      markers: ["priority-1"],
      labels: ["people", "plan"],
    });
    expect([...filterMatches(s, ["priority-1"], [])]).toEqual(["Build"]);
    expect(filterMatches(s, ["priority-1"], ["people"])).toEqual(new Set(["Build", "Hire"]));
  });
});

describe("drill-down", () => {
  it("lays out only the branch, with its topic as the centre", () => {
    const s = sheet();
    s.relationships = [
      { id: "r1", from: "Plan budget", to: "Hire", label: "", controlPoints: [], style: {} },
      { id: "r2", from: "Plan budget", to: "Backend", label: "", controlPoints: [], style: {} },
    ];
    (s.topics.Plan as Topic).collapsed = true;
    const d = drilledSheet(s, "Plan");
    expect(d.rootTopicId).toBe("Plan");
    expect(d.topics.Plan?.collapsed).toBe(false);
    expect(d.relationships.map((r) => r.id)).toEqual(["r1"]);
    // The real sheet is untouched.
    expect(s.topics.Plan?.collapsed).toBe(true);
  });

  it("falls back to the whole sheet for the root or a missing topic", () => {
    const s = sheet();
    expect(drilledSheet(s, null)).toBe(s);
    expect(drilledSheet(s, s.rootTopicId)).toBe(s);
    expect(drilledSheet(s, "gone")).toBe(s);
  });

  it("builds the breadcrumb path", () => {
    const s = sheet();
    expect(pathTo(s, "Backend")).toEqual([s.rootTopicId, "Build", "Backend"]);
  });
});
