import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { useCanvasStore } from "@/canvas/canvasStore";
import { useDocStore } from "@/store/documentStore";
import { openEditor } from "./editorHarness";

const finger = (clientX: number, clientY: number, pointerId = 1) => ({
  clientX,
  clientY,
  pointerId,
  pointerType: "touch",
  button: 0,
});

function topicEl(title: string): Element {
  const topics = useDocStore.getState().sheet?.topics ?? {};
  const id = Object.keys(topics).find((k) => topics[k]?.title === title);
  return document.querySelector(`[data-topic-id="${id}"]`)!;
}
const selectedTitles = () => {
  const { selection, sheet } = useDocStore.getState();
  return selection.map((id) => sheet?.topics[id]?.title);
};
const view = () => useCanvasStore.getState().viewport;

function tap(el: Element) {
  fireEvent.pointerDown(el, finger(50, 50));
  fireEvent.pointerUp(el, finger(50, 50));
}

describe("touch", () => {
  it("selects on tap, edits on double tap, deselects on an empty tap", async () => {
    await openEditor();
    fireEvent.pointerDown(topicEl("A"), finger(50, 50));
    expect(selectedTitles()).not.toContain("A"); // not until the finger lifts
    fireEvent.pointerUp(topicEl("A"), finger(52, 51));
    expect(selectedTitles()).toEqual(["A"]);
    tap(topicEl("A"));
    expect(await screen.findByLabelText("Topic text")).toHaveValue("A");
    fireEvent.keyDown(screen.getByLabelText("Topic text"), { key: "Escape" });
    tap(screen.getByRole("tree"));
    expect(selectedTitles()).toEqual([]);
  });

  it("pans with one finger, even from a topic, without moving the topic", async () => {
    await openEditor();
    const before = view();
    const el = topicEl("A");
    fireEvent.pointerDown(el, finger(100, 100));
    fireEvent.pointerMove(el, finger(120, 100));
    fireEvent.pointerMove(el, finger(160, 130));
    fireEvent.pointerUp(el, finger(160, 130));
    expect(view()).toMatchObject({ x: before.x + 40, y: before.y + 30, k: before.k });
    expect(selectedTitles()).not.toContain("A");
    expect(useDocStore.getState().past).toHaveLength(0);
  });

  it("zooms with two fingers around the point between them", async () => {
    await openEditor();
    const svg = screen.getByRole("tree");
    useCanvasStore.getState().setViewport({ x: 0, y: 0, k: 1 });
    fireEvent.pointerDown(svg, finger(100, 100, 1));
    fireEvent.pointerDown(svg, finger(200, 100, 2));
    fireEvent.pointerMove(svg, finger(50, 100, 1));
    fireEvent.pointerMove(svg, finger(250, 100, 2));
    // Twice as far apart, same middle: twice the zoom, and (150, 100) stays put.
    expect(view().k).toBeCloseTo(2);
    expect(view().x).toBeCloseTo(-150);
    expect(view().y).toBeCloseTo(-100);
    // The finger left behind pans; lifting both ends it.
    fireEvent.pointerUp(svg, finger(250, 100, 2));
    fireEvent.pointerMove(svg, finger(60, 100, 1));
    expect(view().x).toBeCloseTo(-140);
    fireEvent.pointerUp(svg, finger(60, 100, 1));
    fireEvent.pointerMove(svg, finger(90, 100, 1));
    expect(view().x).toBeCloseTo(-140);
  });

  it("edits from the touch toolbar", async () => {
    await openEditor();
    const user = userEvent.setup();
    tap(screen.getByRole("tree"));
    expect(screen.getByRole("button", { name: "Add a subtopic" })).toBeDisabled();
    tap(topicEl("B"));
    await user.click(screen.getByRole("button", { name: "Add a subtopic" }));
    await user.clear(await screen.findByLabelText("Topic text"));
    await user.type(screen.getByLabelText("Topic text"), "Tapped{Enter}");
    expect(selectedTitles()).toEqual(["Tapped"]);
    await user.click(screen.getByRole("button", { name: "Delete selected" }));
    await waitFor(() => expect(topicEl("Tapped")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Undo last change" }));
    expect(topicEl("Tapped")).not.toBeNull();
  });
});
