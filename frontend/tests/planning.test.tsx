/** Custom fields, the table view and task links, through the editor. */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mergeSheets } from "@/features/live/merge";
import { showView } from "@/features/views/viewCommands";
import { useDocStore } from "@/store/documentStore";
import { addField, setFieldValue } from "@/store/fieldOps";
import { addWait } from "@/store/taskLinks";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";

const sheet = () => useDocStore.getState().sheet!;

function plan() {
  const s = sheetFrom({ Design: {}, Build: {} }, "Trip");
  s.topics["Design"]!.task = { done: false, start: "2026-01-05", due: "2026-01-06" };
  s.topics["Build"]!.task = { done: false, start: "2026-01-07", due: "2026-01-08" };
  return s;
}

describe("table view", () => {
  it("adds a field, fills it in and totals it", async () => {
    await openEditor(plan());
    act(() => showView("table"));
    await userEvent.click(await screen.findByRole("button", { name: "Fields…" }));
    await userEvent.type(screen.getByLabelText("New field name"), "Cost");
    await userEvent.selectOptions(screen.getByLabelText("New field type"), "Number");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));

    await userEvent.type(screen.getByLabelText("Cost of Design"), "1,200{Enter}");
    await userEvent.type(screen.getByLabelText("Cost of Build"), "300{Enter}");
    await userEvent.type(screen.getByLabelText("Cost of Build"), "x{Enter}");
    const id = sheet().fields![0]!.id;
    expect(sheet().topics["Design"]!.fields).toEqual({ [id]: 1200 });
    expect(screen.getByLabelText("Cost of Build")).toHaveValue("300");
    expect(screen.getByText("Σ 1,500")).toBeInTheDocument();
    act(() => useDocStore.getState().undo());
    expect(sheet().topics["Build"]!.fields?.[id]).toBeUndefined();
  });

  it("edits titles in place, sorts and filters", async () => {
    await openEditor(plan());
    act(() => showView("table"));
    const title = await screen.findByLabelText("Title of Build");
    await userEvent.clear(title);
    await userEvent.type(title, "Construct{Enter}");
    expect(sheet().topics["Build"]!.title).toBe("Construct");
    await userEvent.click(screen.getByRole("button", { name: "Topic" }));
    expect(screen.getByRole("columnheader", { name: "Topic" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    await userEvent.type(screen.getByLabelText("Filter rows"), "design");
    expect(screen.getByText("1 topic")).toBeInTheDocument();
    expect(screen.queryByLabelText("Title of Construct")).not.toBeInTheDocument();
  });
});

describe("linked tasks", () => {
  it("links from the inspector and moves waiting tasks in the Gantt", async () => {
    await openEditor(plan());
    act(() => useDocStore.getState().select(["Build"]));
    const waits = await screen.findByLabelText("Waiting for", { selector: "select" });
    await userEvent.selectOptions(waits, "Design");
    expect(sheet().topics["Build"]!.task!.after).toEqual(["Design"]);
    expect(
      within(screen.getByRole("list", { name: "Waiting for" })).getByText("Design"),
    ).toBeVisible();

    act(() => showView("gantt"));
    await waitFor(() =>
      expect(document.querySelector('[data-gantt-link="Design>Build"]')).not.toBeNull(),
    );
    const bar = screen.getByRole("slider", { name: /^Design/ });
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(sheet().topics["Build"]!.task).toMatchObject({ start: "2026-01-08", due: "2026-01-09" });
    await userEvent.click(screen.getByLabelText("Move waiting tasks too"));
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(sheet().topics["Build"]!.task!.start).toBe("2026-01-08");
  });

  it("shows on the board what a task waits for", async () => {
    const s = plan();
    addWait(s, "Build", "Design");
    await openEditor(s);
    act(() => showView("board"));
    expect(await screen.findByText("Waiting for Design")).toBeInTheDocument();
  });
});

describe("merging fields", () => {
  it("keeps both people's fields and values", () => {
    const base = plan();
    addField(base, { name: "Cost", kind: "number" }, "f_cost");
    const mine = structuredClone(base);
    const theirs = structuredClone(base);
    setFieldValue(mine, "Design", "f_cost", 5);
    addField(theirs, { name: "Owner", kind: "text" }, "f_owner");
    setFieldValue(theirs, "Design", "f_owner", "Sam");
    const merged = mergeSheets(base, mine, theirs);
    expect(merged.fields!.map((f) => f.id)).toEqual(["f_cost", "f_owner"]);
    expect(merged.topics["Design"]!.fields).toEqual({ f_cost: 5, f_owner: "Sam" });
  });
});
