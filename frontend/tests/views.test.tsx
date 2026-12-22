import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useCanvasStore } from "@/canvas/canvasStore";
import { runCommand } from "@/features/editor/commands";
import { toDay } from "@/features/views/gantt";
import { startPitch, toggleZen } from "@/features/views/viewCommands";
import { useViewStore } from "@/features/views/viewStore";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";
import type { Topic } from "@/types/sheet";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";

const doc = () => useDocStore.getState();
const topic = (id: string) => doc().sheet?.topics[id] as Topic;
const topicEl = (id: string) => document.querySelector(`[data-topic-id="${id}"]`);
const tab = (name: string) => screen.getByRole("tab", { name: new RegExp(name) });

beforeEach(() => {
  doc().reset();
  useViewStore.getState().reset();
  useViewStore.setState({ minimap: true });
  useUiStore.setState({ inspectorOpen: false, colorMode: "light" });
});

describe("outline view", () => {
  it("edits the same document as the map", async () => {
    await openEditor(sheetFrom({ A: { A1: {} }, B: {} }, "Trip"));
    fireEvent.click(tab("Outline"));
    const input = document.querySelector('[data-outline-input="B"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Budget" } });
    expect(topic("B").title).toBe("Budget");

    fireEvent.keyDown(input, { key: "Enter" });
    const added = doc().selection[0] as string;
    expect(topic(added).parentId).toBe(doc().sheet?.rootTopicId);
    expect(doc().sheet?.topics[doc().sheet?.rootTopicId as string]?.children.at(-1)).toBe(added);

    const row = document.querySelector(`[data-outline-input="${added}"]`) as HTMLInputElement;
    fireEvent.keyDown(row, { key: "Tab" });
    expect(topic(added).parentId).toBe("B");
    fireEvent.keyDown(row, { key: "Tab", shiftKey: true });
    expect(topic(added).parentId).toBe(doc().sheet?.rootTopicId);
    // Empty row + Backspace deletes it.
    fireEvent.keyDown(row, { key: "Backspace" });
    expect(doc().sheet?.topics[added]).toBeUndefined();

    fireEvent.click(tab("Map"));
    expect(topicEl("B")?.textContent).toContain("Budget");
  });

  it("hides collapsed children and collapses with the toggle", async () => {
    await openEditor(sheetFrom({ A: { A1: {} } }));
    fireEvent.click(tab("Outline"));
    expect(document.querySelector('[data-outline-row="A1"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Collapse A" }));
    expect(topic("A").collapsed).toBe(true);
    expect(document.querySelector('[data-outline-row="A1"]')).toBeNull();
  });
});

describe("find and replace", () => {
  it("highlights matches, steps through them and replaces", async () => {
    await openEditor(sheetFrom({ Apple: {}, Pineapple: { Seeds: {} }, Pear: {} }));
    fireEvent.keyDown(window, { key: "f", code: "KeyF", ctrlKey: true, metaKey: true });
    // One of ctrl/meta is "Mod" on this platform; open directly if the combo didn't match.
    if (!useViewStore.getState().find.open)
      act(() => useViewStore.getState().setFind({ open: true }));
    const input = await screen.findByRole("textbox", { name: "Find" });
    fireEvent.change(input, { target: { value: "apple" } });
    expect(screen.getByTestId("find-count").textContent).toBe("1 of 2");
    expect(document.querySelectorAll("[data-highlight]").length).toBe(2);
    expect(document.querySelector('[data-highlight="current"]')).not.toBeNull();

    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByTestId("find-count").textContent).toBe("2 of 2");
    expect(doc().selection).toEqual(["Pineapple"]);

    fireEvent.click(screen.getByRole("button", { name: "Show replace" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Replace with" }), {
      target: { value: "berry" },
    });
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(topic("Apple").title).toBe("berry");
    expect(topic("Pineapple").title).toBe("Pineberry");
    act(() => doc().undo());
    expect(topic("Apple").title).toBe("Apple");
  });
});

describe("filters and drill-down", () => {
  it("dims topics without the chosen label", async () => {
    const s = sheetFrom({ A: {}, B: {} });
    (s.topics.A as Topic).labels = ["urgent"];
    await openEditor(s);
    act(() => useViewStore.getState().setFilter({ markers: [], labels: ["urgent"] }));
    expect(screen.getByText(/Filter: 1 topic matches/)).toBeTruthy();
    expect(topicEl("B")?.getAttribute("opacity")).toBe("0.35");
    expect(topicEl("A")?.getAttribute("opacity")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(topicEl("B")?.getAttribute("opacity")).toBe("1");
  });

  it("shows only the drilled branch and goes back up", async () => {
    await openEditor(sheetFrom({ A: { A1: { A11: {} } }, B: {} }));
    act(() => doc().select(["A1"]));
    act(() => runCommand("drillDown"));
    expect(topicEl("A1")).not.toBeNull();
    expect(topicEl("B")).toBeNull();
    const crumbs = screen.getByRole("navigation", { name: "Drill-down path" });
    expect(crumbs.textContent).toContain("A1");
    // Enter on the drilled topic adds a subtopic that stays in view.
    act(() => doc().select(["A1"]));
    act(() => runCommand("addSibling"));
    expect(topic(doc().selection[0] as string).parentId).toBe("A1");
    act(() => doc().stopEditing());
    act(() => runCommand("drillUp"));
    expect(useViewStore.getState().drillRoot).toBe("A");
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Drill-down path" })).getByRole("button", {
        name: "Show the whole map",
      }),
    );
    expect(topicEl("B")).not.toBeNull();
  });
});

describe("zen mode and minimap", () => {
  it("hides the chrome and comes back", async () => {
    await openEditor();
    // jsdom has no layout: give the canvas a size so the minimap draws.
    act(() => useCanvasStore.getState().setSize(800, 600));
    expect(screen.getByTestId("minimap")).toBeTruthy();
    act(() => toggleZen());
    expect(screen.queryByRole("link", { name: "Back to all maps" })).toBeNull();
    expect(screen.queryByTestId("minimap")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Leave zen mode" }));
    expect(screen.getByRole("link", { name: "Back to all maps" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide minimap" }));
    expect(screen.queryByTestId("minimap")).toBeNull();
  });
});

describe("gantt view", () => {
  it("shows dated topics and moves them with the keyboard", async () => {
    const s = sheetFrom({ Design: {}, Build: {} });
    (s.topics.Design as Topic).task = { start: "2026-03-02", due: "2026-03-04", done: false };
    await openEditor(s);
    fireEvent.click(tab("Gantt"));
    const bar = document.querySelector('[data-gantt-bar="Design"]') as HTMLElement;
    expect(bar).not.toBeNull();
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(topic("Design").task).toMatchObject({ start: "2026-03-03", due: "2026-03-05" });
    fireEvent.keyDown(bar, { key: "ArrowLeft", shiftKey: true });
    expect(topic("Design").task?.due).toBe("2026-03-04");

    fireEvent.change(screen.getByRole("combobox", { name: "Schedule a topic" }), {
      target: { value: "Build" },
    });
    const start = toDay(topic("Build").task?.start);
    expect(toDay(topic("Build").task?.due)).toBe((start as number) + 2);
    expect(document.querySelector('[data-gantt-bar="Build"]')).not.toBeNull();
  });

  it("explains how to add tasks when there are none", async () => {
    await openEditor();
    fireEvent.click(tab("Gantt"));
    expect(screen.getByText("No topics have task dates yet.")).toBeTruthy();
  });
});

describe("presentation", () => {
  it("steps through slides, hides one and closes", async () => {
    await openEditor(sheetFrom({ A: { A1: { x: {} } }, B: {} }, "Trip"));
    act(() => startPitch());
    const title = () => screen.getByTestId("pitch-title").textContent;
    expect(title()).toBe("Overview");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(title()).toBe("A");
    fireEvent.click(screen.getByRole("button", { name: "Show slide list" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide “A1”" }));
    expect(doc().sheet?.pitch.slides.find((s) => s.topicId === "A1")?.hidden).toBe(true);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(title()).toBe("B");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("pitch-mode")).toBeNull();
  });
});

describe("brainstorm board", () => {
  it("collects ideas, groups them and adds them to the map", async () => {
    await openEditor(sheetFrom({ A: {} }));
    fireEvent.click(tab("Brainstorm"));
    const input = screen.getByRole("textbox", { name: "New idea" });
    for (const idea of ["Pizza", "Soup"]) {
      fireEvent.change(input, { target: { value: idea } });
      fireEvent.keyDown(input, { key: "Enter" });
    }
    expect(doc().sheet?.brainstorm?.ideas.map((i) => i.text)).toEqual(["Pizza", "Soup"]);

    fireEvent.click(screen.getByRole("button", { name: "New group" }));
    const group = doc().sheet?.brainstorm?.groups[0];
    fireEvent.change(screen.getByRole("textbox", { name: "Group name" }), {
      target: { value: "Food" },
    });
    for (const idea of doc().sheet?.brainstorm?.ideas ?? []) {
      const card = document.querySelector(`[data-idea="${idea.id}"]`) as HTMLElement;
      fireEvent.keyDown(card, { key: "ArrowRight", altKey: true });
    }
    expect(doc().sheet?.brainstorm?.ideas.every((i) => i.groupId === group?.id)).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Add “Food” to the map" }));
    expect(useViewStore.getState().view).toBe("map");
    const food = Object.values(doc().sheet?.topics ?? {}).find((t) => t.title === "Food");
    expect(food?.children.map((c) => topic(c).title)).toEqual(["Pizza", "Soup"]);
    expect(doc().sheet?.brainstorm?.groups).toEqual([]);
  });
});

describe("task board view", () => {
  it("adds a task, moves it across the columns and undoes the move", async () => {
    const s = sheetFrom({ Build: { Design: {} } }, "Launch");
    s.topics.Design!.task = { done: false, progress: 0, due: "2026-12-25" };
    await openEditor(s);
    fireEvent.click(tab("Board"));
    const column = (name: string) => screen.getByRole("region", { name });
    expect(within(column("To do")).getByText("Design")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("New task"), { target: { value: "Write docs" } });
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    const added = doc().selection[0] as string;
    expect(topic(added)).toMatchObject({ title: "Write docs", task: { progress: 0 } });
    expect(within(column("To do")).getByText("Write docs")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Move Design to Doing" }));
    expect(topic("Design").task).toMatchObject({ progress: 50, done: false });
    expect(within(column("Doing")).getByText("Design")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Move Design to Done" }));
    expect(topic("Design").task?.done).toBe(true);
    expect(within(column("Done")).getByText("Design")).toBeInTheDocument();

    act(() => doc().undo());
    expect(topic("Design").task?.done).toBe(false);
  });
});
