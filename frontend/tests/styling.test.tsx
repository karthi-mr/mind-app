import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { useCanvasStore } from "@/canvas/canvasStore";
import {
  addBoundary,
  addCallout,
  addSummary,
  copyStyle,
  pasteStyle,
  resetStyle,
  runCommand,
  startLinking,
} from "@/features/editor/commands";
import { useToastStore } from "@/components/toastStore";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";
import type { Topic } from "@/types/sheet";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";

const doc = () => useDocStore.getState();
const topic = (id: string) => doc().sheet?.topics[id] as Topic;
const inspector = () => screen.getByRole("complementary", { name: "Inspector" });
const topicEl = (id: string) => document.querySelector(`[data-topic-id="${id}"]`) as Element;

beforeEach(() => {
  doc().reset();
  useCanvasStore.setState({ linking: null });
  useUiStore.setState({
    inspectorOpen: true,
    inspectorTab: "style",
    inspectorFocus: null,
    painter: null,
    copiedStyle: null,
    colorMode: "light",
  });
});

describe("theme tab", () => {
  it("switches theme, canvas mode, rainbow, pattern and spacing", async () => {
    await openEditor(sheetFrom({ A: {}, B: {} }));
    act(() => useUiStore.setState({ inspectorTab: "theme" }));
    fireEvent.click(within(inspector()).getByRole("radio", { name: "Grove" }));
    expect(doc().sheet?.theme.id).toBe("grove-light");
    fireEvent.click(within(inspector()).getByRole("radio", { name: "Dark" }));
    expect(doc().sheet?.theme.overrides.mode).toBe("dark");
    // Grove has rainbow on by default: unticking stores the override.
    fireEvent.click(within(inspector()).getByRole("checkbox", { name: /Rainbow branches/ }));
    expect(doc().sheet?.theme.overrides.rainbow).toBe(false);
    fireEvent.click(within(inspector()).getByRole("radio", { name: "Lines" }));
    expect(doc().sheet?.theme.overrides.pattern).toBe("lines");
    expect(document.querySelector("[data-pattern]")?.getAttribute("data-pattern")).toBe("lines");
    fireEvent.click(within(inspector()).getByRole("radio", { name: "Cross" }));
    expect(document.querySelector("[data-pattern]")?.getAttribute("data-pattern")).toBe("cross");
    fireEvent.click(within(inspector()).getByRole("radio", { name: "None" }));
    expect(doc().sheet?.theme.overrides.pattern).toBe("none");
    expect(document.querySelector("[data-pattern]")).toBeNull();
    fireEvent.click(within(inspector()).getByRole("checkbox", { name: "Compact layout" }));
    expect(doc().sheet?.theme.overrides.compact).toBe(true);
    act(() => doc().undo());
    expect(doc().sheet?.theme.overrides.compact).toBeUndefined();
  });

  it("filters themes by collection", async () => {
    await openEditor(sheetFrom({ A: {} }));
    act(() => useUiStore.setState({ inspectorTab: "theme" }));
    const panel = inspector();
    const group = () => within(panel).getByRole("radiogroup", { name: "Theme" });
    fireEvent.click(within(panel).getByRole("button", { name: "Duotone" }));
    expect(within(group()).getAllByRole("radio")).toHaveLength(20);
    fireEvent.click(within(group()).getByRole("radio", { name: "Sunset" }));
    expect(doc().sheet?.theme.id).toBe("sunset-light");
    fireEvent.click(within(panel).getByRole("button", { name: "Outline" }));
    expect(within(group()).getAllByRole("radio")).toHaveLength(20);
    expect(within(group()).queryByRole("radio", { name: "Sunset" })).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "Contrast" }));
    expect(within(group()).getAllByRole("radio")).toHaveLength(20);
    fireEvent.click(within(group()).getByRole("radio", { name: "Beacon" }));
    expect(doc().sheet?.theme.id).toBe("beacon-light");
    fireEvent.click(within(panel).getByRole("button", { name: "All" }));
    expect(within(group()).getAllByRole("radio")).toHaveLength(300);
  });

  it("filters the themes by name and picks one", async () => {
    await openEditor(sheetFrom({ A: {} }));
    act(() => useUiStore.setState({ inspectorTab: "theme" }));
    const panel = inspector();
    expect(within(panel).getAllByRole("radio", { name: /./ }).length).toBeGreaterThanOrEqual(100);
    fireEvent.change(within(panel).getByRole("searchbox", { name: "Search themes" }), {
      target: { value: "sap" },
    });
    const group = within(panel).getByRole("radiogroup", { name: "Theme" });
    expect(
      within(group)
        .getAllByRole("radio")
        .map((r) => r.getAttribute("aria-label")),
    ).toEqual(["Sapphire"]);
    fireEvent.click(within(group).getByRole("radio", { name: "Sapphire" }));
    expect(doc().sheet?.theme.id).toBe("sapphire-light");
    fireEvent.change(within(panel).getByRole("searchbox", { name: "Search themes" }), {
      target: { value: "zzz" },
    });
    expect(within(panel).getByText(/No theme called/)).toBeInTheDocument();
  });
});

describe("style tab", () => {
  it("sets shape, border dash, font, and branch line", async () => {
    await openEditor(sheetFrom({ A: { A1: {} } }));
    act(() => doc().select(["A"]));
    const panel = inspector();
    fireEvent.click(
      within(within(panel).getByRole("radiogroup", { name: "Shape" })).getByRole("radio", {
        name: "Diamond",
      }),
    );
    expect(topic("A").style.shape).toBe("diamond");
    expect(topicEl("A").querySelector('[data-shape="diamond"]')).not.toBeNull();
    fireEvent.click(
      within(within(panel).getByRole("radiogroup", { name: "Border dash" })).getByRole("radio", {
        name: "Dotted",
      }),
    );
    fireEvent.change(within(panel).getByRole("combobox", { name: "Font" }), {
      target: { value: 'Georgia, "Times New Roman", serif' },
    });
    fireEvent.click(
      within(within(panel).getByRole("radiogroup", { name: "Line style" })).getByRole("radio", {
        name: "Tapered",
      }),
    );
    expect(topic("A").style).toMatchObject({
      borderDash: "dotted",
      fontFamily: expect.stringContaining("Georgia"),
      lineStyle: "tapered",
    });
    // The line from A to A1 is now a filled shape.
    const line = [...document.querySelectorAll('[data-connector="branch"]')].find(
      (p) => p.getAttribute("fill") !== "none",
    );
    expect(line).toBeDefined();
  });

  it("copies, pastes, paints and resets styles", async () => {
    await openEditor(sheetFrom({ A: {}, B: {}, C: {} }));
    act(() => {
      doc().select(["A"]);
      doc().commit("s", (d) => {
        (d.topics.A as Topic).style = { fill: "#ff0000", shape: "capsule" };
      });
      copyStyle();
      doc().select(["B"]);
      pasteStyle();
    });
    expect(topic("B").style).toEqual({ fill: "#ff0000", shape: "capsule" });

    act(() => doc().select(["A"]));
    await userEvent.click(within(inspector()).getByRole("button", { name: /Format painter/ }));
    expect(useUiStore.getState().painter).not.toBeNull();
    fireEvent.pointerDown(topicEl("C").querySelector("path") as Element, { button: 0 });
    expect(topic("C").style).toEqual({ fill: "#ff0000", shape: "capsule" });
    expect(useUiStore.getState().painter).toBeNull();

    act(() => {
      doc().select(["C"]);
      resetStyle();
    });
    expect(topic("C").style).toEqual({});
  });
});

describe("relationships", () => {
  it("links two topics by clicking, then edits and deletes the line", async () => {
    await openEditor(sheetFrom({ A: {}, B: {} }));
    act(() => {
      doc().select(["A"]);
      startLinking();
    });
    expect(useCanvasStore.getState().linking?.from).toBe("A");
    fireEvent.pointerDown(topicEl("B").querySelector("path") as Element, { button: 0 });
    expect(doc().sheet?.relationships).toHaveLength(1);
    expect(doc().item?.kind).toBe("relationship");
    expect(screen.getByTestId("relationship-line")).toBeInTheDocument();

    await userEvent.type(
      within(inspector()).getByRole("textbox", { name: "Relationship label" }),
      "causes",
    );
    expect(doc().sheet?.relationships[0]?.label).toBe("causes");
    fireEvent.click(within(inspector()).getByRole("checkbox", { name: "Arrow at start" }));
    expect(doc().sheet?.relationships[0]?.style.arrowStart).toBe(true);

    act(() => runCommand("delete"));
    expect(doc().sheet?.relationships).toEqual([]);
    expect(doc().sheet?.topics.A).toBeDefined();
  });

  it("Escape cancels linking", async () => {
    await openEditor(sheetFrom({ A: {} }));
    act(() => {
      doc().select(["A"]);
      startLinking();
      runCommand("clearSelection");
    });
    expect(useCanvasStore.getState().linking).toBeNull();
  });
});

describe("boundaries, summaries and callouts", () => {
  it("adds each one from the selection and draws it", async () => {
    await openEditor(sheetFrom({ A: { A1: {}, A2: {} }, B: {} }));
    act(() => {
      doc().select(["A1", "A2"]);
      addBoundary();
    });
    expect(doc().item?.kind).toBe("boundary");
    expect(document.querySelector("[data-boundary-id]")).not.toBeNull();
    await userEvent.type(
      within(inspector()).getByRole("textbox", { name: "Boundary title" }),
      "Scope",
    );
    expect(doc().sheet?.boundaries[0]?.title).toBe("Scope");

    act(() => {
      doc().select(["A1", "A2"]);
      addSummary();
    });
    const sumId = doc().sheet?.summaries[0]?.topicId as string;
    expect(doc().editingId).toBe(sumId);
    act(() => doc().stopEditing());
    expect(topicEl(sumId)).not.toBeNull();

    act(() => {
      doc().select(["B"]);
      addCallout();
    });
    expect(doc().sheet?.callouts).toHaveLength(1);
    expect(document.querySelector('[data-connector="callout"]')).not.toBeNull();
  });

  it("explains when the selection can't take a summary", async () => {
    await openEditor(sheetFrom({ A: { A1: {} }, B: {} }));
    act(() => {
      doc().select(["A1", "B"]);
      addSummary();
    });
    expect(doc().sheet?.summaries).toEqual([]);
    expect(
      useToastStore
        .getState()
        .toasts.map((t) => t.message)
        .join(),
    ).toMatch(/same parent/);
  });
});
