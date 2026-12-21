import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";
import type { Topic } from "@/types/sheet";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";

const topic = (id: string) => useDocStore.getState().sheet?.topics[id] as Topic;

async function openWithSelection(id = "A") {
  const canvas = await openEditor(sheetFrom({ A: {}, B: {} }, "Trip"));
  act(() => useDocStore.getState().select([id]));
  return canvas;
}

beforeEach(() => {
  useDocStore.getState().reset();
  useUiStore.setState({ inspectorOpen: true, inspectorTab: "topic", inspectorFocus: null });
});

describe("inspector", () => {
  it("adds and removes a marker; it then shows on the canvas", async () => {
    await openWithSelection();
    const inspector = screen.getByRole("complementary", { name: "Inspector" });
    fireEvent.click(within(inspector).getByRole("button", { name: "Priority 2" }));
    expect(topic("A").markers).toEqual(["priority-2"]);
    expect(within(inspector).getByRole("button", { name: "Priority 2" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Same group replaces, it does not stack.
    fireEvent.click(within(inspector).getByRole("button", { name: "Priority 5" }));
    expect(topic("A").markers).toEqual(["priority-5"]);
    expect(document.querySelector('[data-marker="priority-5"]')).not.toBeNull();
  });

  it("adds labels by typing, and reuses labels from the map", async () => {
    await openWithSelection();
    const input = screen.getByRole("combobox", { name: "Add a label" });
    await userEvent.type(input, "Urgent{Enter}");
    expect(topic("A").labels).toEqual(["Urgent"]);
    act(() => useDocStore.getState().select(["B"]));
    fireEvent.click(await screen.findByRole("button", { name: "+ Urgent" }));
    expect(topic("B").labels).toEqual(["Urgent"]);
    fireEvent.click(screen.getByRole("button", { name: "Remove label Urgent" }));
    expect(topic("B").labels).toEqual([]);
  });

  it("saves safe web links and refuses script links", async () => {
    await openWithSelection();
    const address = screen.getByRole("textbox", { name: "Web address" });
    await userEvent.type(address, "javascript:alert(1){Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(/web address/i);
    expect(topic("A").hyperlink).toBeNull();
    await userEvent.clear(address);
    await userEvent.type(address, "example.com/docs{Enter}");
    expect(topic("A").hyperlink).toEqual({ kind: "url", target: "https://example.com/docs" });
    expect(document.querySelector('[data-indicator="link"]')).not.toBeNull();
  });

  it("links to another topic", async () => {
    await openWithSelection();
    fireEvent.click(screen.getByRole("radio", { name: "Topic" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Linked topic" }), {
      target: { value: "B" },
    });
    expect(topic("A").hyperlink).toEqual({ kind: "topic", target: "B" });
  });

  it("edits task info and shows the task indicator", async () => {
    await openWithSelection();
    fireEvent.click(screen.getByRole("button", { name: /add task info/i }));
    fireEvent.change(screen.getByLabelText(/^Progress:/), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Due"), { target: { value: "2027-01-31" } });
    await userEvent.type(screen.getByLabelText("Assignee"), "Sam");
    expect(topic("A").task).toMatchObject({ progress: 40, due: "2027-01-31", assignee: "Sam" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Done" }));
    expect(topic("A").task).toMatchObject({ done: true, progress: 100 });
    expect(document.querySelector('[data-indicator="task"]')).not.toBeNull();
  });

  it("adds a timestamped comment", async () => {
    await openWithSelection();
    await userEvent.type(screen.getByRole("textbox", { name: "New comment" }), "Check budget");
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    expect(topic("A").comments).toHaveLength(1);
    expect(topic("A").comments[0]?.text).toBe("Check budget");
    expect(screen.getByText("Check budget")).toBeInTheDocument();
  });

  it("previews LaTeX and reports errors", async () => {
    await openWithSelection();
    const field = screen.getByRole("textbox", { name: "LaTeX equation" });
    fireEvent.change(field, { target: { value: "\\frac{1}{2}" } });
    expect(topic("A").equation).toBe("\\frac{1}{2}");
    expect(screen.getByLabelText("Equation preview").innerHTML).toContain("katex");
    fireEvent.change(field, { target: { value: "\\frac{1" } });
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("typing in a field is one undo step, and canvas shortcuts don't fire from fields", async () => {
    const canvas = await openWithSelection();
    const field = screen.getByRole("textbox", { name: "LaTeX equation" });
    for (const v of ["x", "x^", "x^2"]) fireEvent.change(field, { target: { value: v } });
    act(() => useDocStore.getState().undo());
    expect(topic("A").equation).toBeNull();
    fireEvent.keyDown(field, { key: "Delete", code: "Delete" });
    expect(topic("A")).toBeDefined();
    expect(canvas).toBeInTheDocument();
  });

  it("clicking a topic's notes icon opens the notes tab", async () => {
    const sheet = sheetFrom({ A: {} }, "Trip");
    (sheet.topics.A as Topic).notes = {
      html: "<p>Remember <strong>this</strong></p>",
      text: "Remember this",
    };
    await openEditor(sheet);
    const icon = document.querySelector('[data-indicator="notes"]') as Element;
    fireEvent.pointerDown(icon, { button: 0 });
    await waitFor(() => expect(useUiStore.getState().inspectorTab).toBe("notes"));
    expect(useDocStore.getState().selection).toEqual(["A"]);
    const editor = await screen.findByLabelText("Topic notes");
    expect(editor.innerHTML).toContain("<strong>this</strong>");
  });

  it("can be hidden and shown again", async () => {
    await openWithSelection();
    fireEvent.click(screen.getAllByRole("button", { name: "Hide inspector" })[0] as HTMLElement);
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show inspector" }));
    expect(screen.getByRole("complementary", { name: "Inspector" })).toBeInTheDocument();
  });
});

describe("images on the canvas", () => {
  const attachment = {
    id: "0f8fad5b-d9cb-469f-a165-70867728950e",
    map_id: "m1",
    filename: "photo.png",
    mime: "image/png",
    size: 10,
    created_at: "2026-12-21T00:00:00Z",
    url: "/api/attachments/0f8fad5b-d9cb-469f-a165-70867728950e",
  };

  beforeEach(() => {
    // jsdom never decodes images: report a 600×300 picture as soon as src is set.
    class FakeImage {
      naturalWidth = 600;
      naturalHeight = 300;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal("Image", FakeImage);
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("dropping an image file on a topic uploads it and shows it", async () => {
    const uploads: string[] = [];
    await openEditor(sheetFrom({ A: {} }, "Trip"), (url, init) => {
      if (url.endsWith("/maps/m1/attachments") && init?.method === "POST") {
        uploads.push(url);
        return { status: 201, body: attachment };
      }
      return null;
    });
    const canvas = screen.getByRole("application");
    const file = new File([new Uint8Array([137, 80, 78, 71])], "photo.png", { type: "image/png" });
    const target = document.querySelector('[data-topic-id="A"]') as Element;
    document.elementFromPoint = () => target;
    fireEvent.drop(canvas, { dataTransfer: { types: ["Files"], files: [file] } });
    await waitFor(() => expect(topic("A").image).not.toBeNull());
    expect(uploads).toHaveLength(1);
    expect(topic("A").image).toMatchObject({
      src: attachment.url,
      attachmentId: attachment.id,
      width: 240,
      height: 120,
    });
    expect(document.querySelector(`image[href="${attachment.url}"]`)).not.toBeNull();
  });

  it("dragging the resize handle resizes the image as one undo step", async () => {
    const sheet = sheetFrom({ A: {} }, "Trip");
    (sheet.topics.A as Topic).image = {
      src: attachment.url,
      width: 200,
      height: 100,
      placement: "top",
    };
    await openEditor(sheet);
    act(() => useDocStore.getState().select(["A"]));
    // The handle appears once the image has been measured: wait for it.
    const handle = await waitFor(() => {
      const el = document.querySelector('[data-image-resize="A"]');
      if (!el) throw new Error("resize handle not drawn yet");
      return el;
    });
    const svg = screen.getByRole("tree");
    fireEvent.pointerDown(handle, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { clientX: 130, clientY: 100 });
    fireEvent.pointerMove(svg, { clientX: 160, clientY: 100 });
    fireEvent.pointerUp(svg);
    expect(topic("A").image).toMatchObject({ width: 260, height: 130 });
    act(() => useDocStore.getState().undo());
    expect(topic("A").image).toMatchObject({ width: 200, height: 100 });
  });
});
