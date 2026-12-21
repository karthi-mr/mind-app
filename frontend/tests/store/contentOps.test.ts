import { describe, expect, it } from "vitest";
import {
  addComment,
  addLabel,
  allLabels,
  deleteComment,
  fitImageSize,
  indicatorsOf,
  normalizeUrl,
  removeLabel,
  resizeImage,
  setImage,
  setNotes,
  setStyle,
  setTask,
  toggleMarker,
} from "@/store/contentOps";
import { removeTopics } from "@/store/topicOps";
import { sheetFrom } from "../fixtures";

const t = (s: ReturnType<typeof sheetFrom>, id: string) => {
  const topic = s.topics[id];
  if (!topic) throw new Error(id);
  return topic;
};

describe("markers", () => {
  it("keeps one marker per exclusive group", () => {
    const s = sheetFrom({ A: {} });
    toggleMarker(s, ["A"], "priority-1");
    toggleMarker(s, ["A"], "flag-red");
    toggleMarker(s, ["A"], "priority-3");
    expect(t(s, "A").markers).toEqual(["flag-red", "priority-3"]);
  });

  it("allows several symbols and people", () => {
    const s = sheetFrom({ A: {} });
    toggleMarker(s, ["A"], "symbol-check");
    toggleMarker(s, ["A"], "symbol-heart");
    toggleMarker(s, ["A"], "person-blue");
    toggleMarker(s, ["A"], "person-red");
    expect(t(s, "A").markers).toHaveLength(4);
  });

  it("toggles across a selection: adds to all, then removes from all", () => {
    const s = sheetFrom({ A: {}, B: {} });
    toggleMarker(s, ["A"], "star-blue");
    toggleMarker(s, ["A", "B"], "star-blue");
    expect(t(s, "B").markers).toEqual(["star-blue"]);
    toggleMarker(s, ["A", "B"], "star-blue");
    expect(t(s, "A").markers).toEqual([]);
    expect(t(s, "B").markers).toEqual([]);
  });
});

describe("labels", () => {
  it("adds trimmed labels once per topic, case-insensitively", () => {
    const s = sheetFrom({ A: {}, B: {} });
    addLabel(s, ["A", "B"], "  Urgent  ");
    addLabel(s, ["A"], "urgent");
    addLabel(s, ["A"], "   ");
    expect(t(s, "A").labels).toEqual(["Urgent"]);
    removeLabel(s, ["B"], "Urgent");
    expect(t(s, "B").labels).toEqual([]);
  });

  it("lists labels used in the map, most used first", () => {
    const s = sheetFrom({ A: {}, B: {}, C: {} });
    addLabel(s, ["A"], "Zeta");
    addLabel(s, ["A", "B", "C"], "Alpha");
    addLabel(s, ["B", "C"], "Beta");
    expect(allLabels(s)).toEqual(["Alpha", "Beta", "Zeta"]);
  });
});

describe("links", () => {
  it.each([
    ["example.com", "https://example.com"],
    ["https://a.b/c?d=1", "https://a.b/c?d=1"],
    ["http://x.org", "http://x.org"],
    ["me@example.com", "mailto:me@example.com"],
    ["mailto:me@example.com", "mailto:me@example.com"],
  ])("normalises %s", (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it.each(["javascript:alert(1)", "data:text/html,hi", "vbscript:x", "not a url", ""])(
    "rejects %s",
    (input) => {
      expect(normalizeUrl(input)).toBeNull();
    },
  );

  it("drops topic links when the target is deleted", () => {
    const s = sheetFrom({ A: {}, B: {} });
    t(s, "A").hyperlink = { kind: "topic", target: "B" };
    removeTopics(s, ["B"]);
    expect(t(s, "A").hyperlink).toBeNull();
  });
});

describe("notes, task, comments, style", () => {
  it("stores empty notes as null", () => {
    const s = sheetFrom({ A: {} });
    setNotes(s, "A", { html: "<p></p>", text: "" });
    expect(t(s, "A").notes).toBeNull();
    setNotes(s, "A", { html: "<p>Hi</p>", text: "Hi" });
    expect(t(s, "A").notes?.text).toBe("Hi");
  });

  it("keeps progress and done in step", () => {
    const s = sheetFrom({ A: {} });
    setTask(s, "A", { progress: 40 });
    expect(t(s, "A").task).toMatchObject({ progress: 40, done: false });
    setTask(s, "A", { progress: 100 });
    expect(t(s, "A").task?.done).toBe(true);
    setTask(s, "A", { done: false, progress: 60 });
    expect(t(s, "A").task).toMatchObject({ progress: 60, done: false });
    setTask(s, "A", { done: true });
    expect(t(s, "A").task?.progress).toBe(100);
    setTask(s, "A", null);
    expect(t(s, "A").task).toBeNull();
  });

  it("adds and deletes timestamped comments", () => {
    const s = sheetFrom({ A: {} });
    addComment(s, "A", "c1", "  Looks good ", new Date("2026-12-21T10:00:00Z"));
    addComment(s, "A", "c2", "   ", new Date());
    expect(t(s, "A").comments).toEqual([
      { id: "c1", text: "Looks good", createdAt: "2026-12-21T10:00:00.000Z" },
    ]);
    deleteComment(s, "A", "c1");
    expect(t(s, "A").comments).toEqual([]);
  });

  it("merges style patches and removes undefined keys", () => {
    const s = sheetFrom({ A: {}, B: {} });
    setStyle(s, ["A", "B"], { fill: "#ff0000", italic: true });
    setStyle(s, ["A"], { fill: undefined });
    expect(t(s, "A").style).toEqual({ italic: true });
    expect(t(s, "B").style).toEqual({ fill: "#ff0000", italic: true });
  });

  it("lists indicators for extra content", () => {
    const s = sheetFrom({ A: {} });
    expect(indicatorsOf(t(s, "A"))).toEqual([]);
    setNotes(s, "A", { html: "<p>x</p>", text: "x" });
    setTask(s, "A", { progress: 10 });
    t(s, "A").attachments = ["0f8fad5b-d9cb-469f-a165-70867728950e"];
    expect(indicatorsOf(t(s, "A"))).toEqual(["notes", "attachment", "task"]);
  });
});

describe("images", () => {
  it("fits large images to the default width and keeps small ones", () => {
    expect(fitImageSize(1200, 600)).toEqual({ width: 240, height: 120 });
    expect(fitImageSize(300, 900)).toEqual({ width: 80, height: 240 });
    expect(fitImageSize(100, 50)).toEqual({ width: 100, height: 50 });
  });

  it("resizes keeping the aspect ratio, within limits", () => {
    const s = sheetFrom({ A: {} });
    setImage(s, "A", { src: "https://x.test/a.png", width: 200, height: 100, placement: "top" });
    resizeImage(s, "A", 300);
    expect(t(s, "A").image).toMatchObject({ width: 300, height: 150 });
    resizeImage(s, "A", 2);
    expect(t(s, "A").image).toMatchObject({ width: 16, height: 8 });
  });
});
