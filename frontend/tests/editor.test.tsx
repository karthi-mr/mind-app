import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { isMac } from "@/hooks/hotkeys";
import { useDocStore } from "@/store/documentStore";
import { sheetFrom } from "./fixtures";
import { openEditor, saved } from "./editorHarness";

const titles = () => Object.values(useDocStore.getState().sheet?.topics ?? {}).map((t) => t.title);
const doc = () => useDocStore.getState();

beforeEach(() => useDocStore.getState().reset());

describe("editor", () => {
  it("renders every topic of the sheet", async () => {
    await openEditor();
    const tree = screen.getByRole("tree", { name: "Trip" });
    for (const name of ["Trip", "A", "A1", "B"]) {
      expect(within(tree).getByRole("treeitem", { name })).toBeInTheDocument();
    }
  });

  it("adds a subtopic with Tab and names it by typing", async () => {
    const canvas = await openEditor();
    act(() => doc().select(["B"]));
    fireEvent.keyDown(canvas, { key: "Tab" });
    const input = await screen.findByLabelText("Topic text");
    fireEvent.change(input, { target: { value: "Flights" } });
    fireEvent.keyDown(input, { key: "Enter" });
    const b = doc().sheet?.topics.B;
    expect(b?.children).toHaveLength(1);
    expect(doc().sheet?.topics[b?.children[0] as string]?.title).toBe("Flights");
    expect(screen.getByRole("treeitem", { name: "Flights" })).toBeInTheDocument();
  });

  it("adds siblings with Enter, deletes with Delete and undoes", async () => {
    const canvas = await openEditor();
    act(() => doc().select(["A1"]));
    fireEvent.keyDown(canvas, { key: "Enter" });
    fireEvent.keyDown(await screen.findByLabelText("Topic text"), { key: "Escape" });
    expect(doc().sheet?.topics.A?.children).toHaveLength(2);

    act(() => doc().select(["A"]));
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(titles()).not.toContain("A");
    expect(doc().selection).toEqual(["B"]);

    fireEvent.keyDown(canvas, { key: "z", code: "KeyZ", [isMac ? "metaKey" : "ctrlKey"]: true });
    expect(titles()).toContain("A");
  });

  it("starts editing when a character is typed", async () => {
    const canvas = await openEditor();
    act(() => doc().select(["B"]));
    fireEvent.keyDown(canvas, { key: "x" });
    const input = (await screen.findByLabelText("Topic text")) as HTMLTextAreaElement;
    expect(input.value).toBe("x");
  });

  it("collapses with Space and shows the hidden count", async () => {
    const canvas = await openEditor();
    act(() => doc().select(["A"]));
    fireEvent.keyDown(canvas, { key: " ", code: "Space" });
    fireEvent.keyUp(canvas, { key: " ", code: "Space" });
    expect(doc().sheet?.topics.A?.collapsed).toBe(true);
    expect(screen.queryByRole("treeitem", { name: "A1" })).toBeNull();
    expect(screen.getByRole("button", { name: "Expand (1 hidden)" })).toBeInTheDocument();
  });

  it("promotes with Shift+Tab and navigates with arrows", async () => {
    const canvas = await openEditor(sheetFrom({ A: { A1: { deep: {} } } }, "Trip"));
    act(() => doc().select(["deep"]));
    fireEvent.keyDown(canvas, { key: "Tab", shiftKey: true });
    expect(doc().sheet?.topics.A?.children).toEqual(["A1", "deep"]);

    act(() => doc().select(["t_root"]));
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    expect(doc().selection).toEqual(["A"]);
  });

  it("autosaves changes with the current revision", async () => {
    const canvas = await openEditor();
    act(() => doc().select(["B"]));
    fireEvent.keyDown(canvas, { key: "Tab" });
    fireEvent.keyDown(await screen.findByLabelText("Topic text"), { key: "Escape" });
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 3000 });
    expect(saved[0]?.revision).toBe(1);
    expect(Object.keys(saved[0]?.content.topics ?? {})).toHaveLength(5);
    await waitFor(() => expect(doc().revision).toBe(2));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });
});
