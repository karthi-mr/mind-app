import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { computeDrop } from "@/canvas/dnd";
import { dropTopics, nudgeSelection, resetSelectionPosition } from "@/features/editor/commands";
import { layout, type Box } from "@/layout";
import { approxTextWidth, createMeasurer } from "@/layout/measure";
import { useDocStore } from "@/store/documentStore";
import { detachTopic, moveTopic, setOffset } from "@/store/topicOps";
import { useUiStore } from "@/store/uiStore";
import type { Topic } from "@/types/sheet";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";

const topic = (id: string) => useDocStore.getState().sheet?.topics[id] as Topic;

beforeEach(() => {
  useDocStore.getState().reset();
  useUiStore.setState({ inspectorOpen: true, inspectorTab: "structure", inspectorFocus: null });
});

describe("floating topic operations", () => {
  it("detaches a branch and attaches it again", () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    expect(detachTopic(s, "A", { x: 300.4, y: 200 })).toBe(true);
    expect(s.topics.t_root?.children).toEqual(["B"]);
    expect(s.floatingTopicIds).toEqual(["A"]);
    expect(s.topics.A).toMatchObject({
      parentId: null,
      isFloating: true,
      position: { x: 300, y: 200 },
    });
    expect(detachTopic(s, "t_root", { x: 0, y: 0 })).toBe(false);

    expect(moveTopic(s, "A", "B", 0)).toBe(true);
    expect(s.floatingTopicIds).toEqual([]);
    expect(s.topics.B?.children).toEqual(["A"]);
    expect(s.topics.A).toMatchObject({ parentId: "B", isFloating: false, position: null });
  });

  it("clears an offset of zero", () => {
    const s = sheetFrom({ A: {} });
    setOffset(s, "A", { x: 12.4, y: -3 });
    expect(s.topics.A?.offset).toEqual({ x: 12, y: -3 });
    setOffset(s, "A", { x: 0, y: 0 });
    expect(s.topics.A?.offset).toBeNull();
    setOffset(s, "t_root", { x: 5, y: 5 });
    expect(s.topics.t_root?.offset).toBeNull();
  });
});

describe("drop targets", () => {
  it("uses left/right edges for siblings laid out in a row", () => {
    const s = sheetFrom({ A: {}, B: {}, C: {} });
    s.structure = { type: "org", variant: "down" };
    const r = layout(s, createMeasurer(approxTextWidth));
    const b = r.boxes.get("B") as Box;
    const mid = b.y + b.height / 2;
    expect(computeDrop(s, r, ["C"], { x: b.x + 2, y: mid })).toMatchObject({
      kind: "before",
      index: 1,
      axis: "x",
    });
    expect(computeDrop(s, r, ["C"], { x: b.x + b.width - 2, y: mid })).toMatchObject({
      kind: "after",
      index: 2,
    });
    expect(computeDrop(s, r, ["C"], { x: b.x + b.width / 2, y: mid })).toMatchObject({
      kind: "child",
      targetId: "B",
    });
    // Children grow downwards, so just below the box still means "make it a child".
    expect(
      computeDrop(s, r, ["C"], { x: b.x + b.width / 2, y: b.y + b.height + 20 }),
    ).toMatchObject({ kind: "child" });
    expect(computeDrop(s, r, ["C"], { x: 5000, y: 5000 })).toBeNull();
  });
});

describe("editor commands", () => {
  it("detaches on empty canvas, moves floating topics, and undoes", async () => {
    await openEditor(sheetFrom({ A: { A1: {} }, B: {} }));
    act(() => dropTopics(["A"], null, { x: 0, y: 0 }, { x: 400, y: 250 }));
    expect(useDocStore.getState().sheet?.floatingTopicIds).toEqual(["A"]);
    expect(topic("A").position).toEqual({ x: 400, y: 250 });
    act(() => dropTopics(["A"], null, { x: 400, y: 250 }, { x: 450, y: 240 }));
    expect(topic("A").position).toEqual({ x: 450, y: 240 });
    act(() => dropTopics(["A"], { parentId: "B" }, { x: 0, y: 0 }, { x: 0, y: 0 }));
    expect(topic("A").parentId).toBe("B");
    act(() => useDocStore.getState().undo());
    expect(topic("A").parentId).toBeNull();
  });

  it("nudges with the keyboard as one undo step, then resets", async () => {
    await openEditor(sheetFrom({ A: {}, B: {} }));
    act(() => useDocStore.getState().select(["A"]));
    act(() => {
      nudgeSelection(10, 0);
      nudgeSelection(10, 0);
      nudgeSelection(0, -10);
    });
    expect(topic("A").offset).toEqual({ x: 20, y: -10 });
    act(() => resetSelectionPosition());
    expect(topic("A").offset).toBeNull();
    act(() => useDocStore.getState().undo());
    act(() => useDocStore.getState().undo());
    expect(topic("A").offset).toBeNull();
  });
});

describe("structure tab", () => {
  it("changes the map structure and a branch's own structure", async () => {
    await openEditor(sheetFrom({ A: { A1: {} }, B: {} }));
    const inspector = screen.getByRole("complementary", { name: "Inspector" });
    const map = within(inspector).getByRole("radiogroup", { name: "Map structure" });
    fireEvent.click(within(map).getByRole("radio", { name: "Org chart" }));
    expect(useDocStore.getState().sheet?.structure).toEqual({ type: "org", variant: "down" });
    fireEvent.click(within(inspector).getByRole("radio", { name: "Up" }));
    expect(useDocStore.getState().sheet?.structure).toEqual({ type: "org", variant: "up" });

    act(() => useDocStore.getState().select(["A"]));
    fireEvent.click(
      await within(inspector).findByRole("checkbox", { name: "Use its own structure" }),
    );
    expect(topic("A").structureOverride).toEqual({ type: "logic", variant: "right" });
    const own = within(inspector).getByRole("radiogroup", { name: "Branch structure" });
    fireEvent.click(within(own).getByRole("radio", { name: "Fishbone" }));
    expect(topic("A").structureOverride).toEqual({ type: "fishbone", variant: "right" });
    fireEvent.click(within(inspector).getByRole("checkbox", { name: "Use its own structure" }));
    expect(topic("A").structureOverride).toBeNull();
  });

  it("draws timeline spines and table grids on the canvas", async () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    s.structure = { type: "treeTable", variant: null };
    await openEditor(s);
    expect(document.querySelectorAll("path").length).toBeGreaterThan(0);
    act(() =>
      useDocStore.getState().commit("t", (d) => {
        d.structure = { type: "timeline", variant: "horizontal" };
      }),
    );
    expect(screen.getAllByRole("treeitem").length).toBe(4);
  });
});
