import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { AppRoutes } from "@/app/routes";
import { linkQueryAt } from "@/canvas/linkQuery";
import { useDocStore } from "@/store/documentStore";
import { topicStats } from "@/store/stats";
import { useUiStore } from "@/store/uiStore";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

const doc = () => useDocStore.getState();
const summary = (id: string, title: string) => ({
  id,
  title,
  folder_id: null,
  thumbnail_path: null,
  is_starred: false,
  archived_at: null,
  deleted_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  revision: 1,
});
const hit = (map_id: string, map_title: string, text: string) => ({
  map_id,
  map_title,
  sheet_id: "s9",
  sheet_title: "Sheet 1",
  topic_id: "t_x",
  text,
});

beforeEach(() => useDocStore.getState().reset());

describe("linkQueryAt", () => {
  it("finds an open [[ before the caret", () => {
    expect(linkQueryAt("See [[bud", 9)).toBe("bud");
    expect(linkQueryAt("[[", 2)).toBe("");
    expect(linkQueryAt("See [[bud]] ok", 14)).toBeNull();
    expect(linkQueryAt("no link", 7)).toBeNull();
    expect(linkQueryAt("[[a\nb", 5)).toBeNull();
  });
});

describe("topicStats", () => {
  it("counts topics and averages task progress, for the sheet or one branch", () => {
    const sheet = sheetFrom({ A: { A1: {}, A2: {} }, B: {} }, "Root");
    sheet.topics.A1!.task = { done: true };
    sheet.topics.A2!.task = { done: false, progress: 50 };
    sheet.topics.B!.task = { done: false };
    sheet.topics.B!.labels = ["x", "y"];
    const all = topicStats(sheet);
    expect(all).toMatchObject({ topics: 5, tasks: 3, done: 1, progress: 50, labels: 2 });
    expect(topicStats(sheet, "A")).toMatchObject({ topics: 3, tasks: 2, done: 1, progress: 75 });
    expect(topicStats(sheetFrom({}, "Solo")).progress).toBeNull();
  });
});

describe("links between maps", () => {
  it("[[ suggests maps and links the topic to the one picked", async () => {
    const canvas = await openEditor(undefined, (url) => {
      if (url.includes("/maps?view=active")) {
        return { status: 200, body: [summary("m1", "Trip"), summary("m2", "Budget")] };
      }
      return null;
    });
    act(() => doc().select(["B"]));
    fireEvent.keyDown(canvas, { key: "F2" });
    const input = await screen.findByLabelText("Topic text");
    fireEvent.change(input, { target: { value: "See [[bud" } });
    const list = await screen.findByRole("listbox", { name: "Link to a map" });
    // The map being edited isn't offered.
    expect(within(list).queryByRole("option", { name: "Trip" })).toBeNull();
    expect(await within(list).findByRole("option", { name: "Budget" })).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input).toHaveValue("See Budget");
    fireEvent.keyDown(input, { key: "Enter" });
    const b = doc().sheet?.topics.B;
    expect(b?.title).toBe("See Budget");
    expect(b?.hyperlink).toEqual({ kind: "map", target: "m2" });
  });

  it("shows counts and the maps linking here in the Structure tab", async () => {
    await openEditor(undefined, (url) =>
      url.endsWith("/maps/m1/backlinks")
        ? { status: 200, body: [hit("m7", "Budget", "See the trip")] }
        : null,
    );
    act(() => useUiStore.getState().openInspector("structure"));
    const counts = await screen.findByLabelText("Sheet counts");
    expect(within(counts).getByText("Topics").nextSibling).toHaveTextContent("4");
    const link = await screen.findByRole("link", { name: /See the trip/ });
    expect(link).toHaveAttribute("href", "/maps/m7?sheet=s9&topic=t_x");
  });
});

describe("labels on the dashboard", () => {
  it("lists labels and shows the topics carrying one", async () => {
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.endsWith("/labels"))
        return { status: 200, body: [{ label: "urgent", count: 2, maps: 2 }] };
      if (url.includes("/labels/topics?label=urgent")) {
        return {
          status: 200,
          body: [hit("m1", "Trip", "Book trains"), hit("m2", "Budget", "Pay")],
        };
      }
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/maps");
    await userEvent.setup().click(await screen.findByRole("button", { name: /urgent/ }));
    expect(await screen.findByRole("heading", { name: "urgent" })).toBeInTheDocument();
    expect(screen.getByText("2 topics in 2 maps")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /Book trains/ })).toBeInTheDocument(),
    );
  });
});
