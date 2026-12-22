import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { AppRoutes } from "@/app/routes";
import { useDocStore } from "@/store/documentStore";
import { blankSheet } from "@/store/topicOps";
import type { MapSummary } from "@/types/api";
import { openEditor, saved } from "./editorHarness";
import { sheetFrom } from "./fixtures";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

const map = (over: Partial<MapSummary> = {}): MapSummary => ({
  id: "m1",
  title: "Project plan",
  folder_id: null,
  thumbnail_path: null,
  is_starred: false,
  archived_at: null,
  deleted_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
  revision: 1,
  ...over,
});

type Call = { url: string; method: string; body: unknown };

function recordCalls(
  handler: (url: string, method: string) => { status: number; body?: unknown } | null,
) {
  const calls: Call[] = [];
  mockFetch((url, init) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
    return handler(url, method) ?? { status: 200, body: [] };
  });
  return calls;
}

async function openMenu(name: RegExp | string) {
  const trigger = await screen.findByRole("button", { name });
  act(() => trigger.focus());
  await userEvent.keyboard("{Enter}");
  return screen.findByRole("menu");
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("dashboard file actions", () => {
  it("archives a map from its menu", async () => {
    const calls = recordCalls((url, method) =>
      url.includes("/api/maps?") && method === "GET" ? { status: 200, body: [map()] } : null,
    );
    renderWithProviders(<AppRoutes />, "/maps");
    const menu = await openMenu(/actions for project plan/i);
    await userEvent.click(within(menu).getByRole("menuitem", { name: /archive/i }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        url: "/api/maps/m1",
        method: "PATCH",
        body: { archived: true },
      }),
    );
  });

  it("deletes a trashed map for good after confirming", async () => {
    const calls = recordCalls((url, method) =>
      url.includes("view=trash") && method === "GET"
        ? { status: 200, body: [map({ deleted_at: "2026-01-03T00:00:00Z" })] }
        : method === "DELETE"
          ? { status: 204 }
          : null,
    );
    renderWithProviders(<AppRoutes />, "/maps?view=trash");
    expect(await screen.findByText(/deleted for good after 30 days/i)).toBeInTheDocument();
    const menu = await openMenu(/actions for project plan/i);
    await userEvent.click(within(menu).getByRole("menuitem", { name: /delete forever/i }));
    const dialog = await screen.findByRole("dialog", { name: /delete this map forever/i });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete forever" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
    expect(calls.find((c) => c.method === "DELETE")?.url).toBe("/api/maps/m1");
  });

  it("empties the whole trash after one confirmation", async () => {
    let trash = [
      map({ deleted_at: "2026-01-03T00:00:00Z" }),
      map({ id: "m2", title: "Old notes", deleted_at: "2026-01-04T00:00:00Z" }),
    ];
    const calls = recordCalls((url, method) => {
      if (url.endsWith("/maps/trash/empty") && method === "POST") {
        const deleted = trash.length;
        trash = [];
        return { status: 200, body: { deleted } };
      }
      if (url.includes("view=trash") && method === "GET") return { status: 200, body: trash };
      return null;
    });
    renderWithProviders(<AppRoutes />, "/maps?view=trash");
    expect(await screen.findByText("Old notes")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Empty trash" }));
    const dialog = await screen.findByRole("dialog", { name: "Empty the trash?" });
    expect(dialog).toHaveTextContent("deletes all 2 maps for good");
    await userEvent.click(within(dialog).getByRole("button", { name: "Empty trash" }));
    await waitFor(() => expect(screen.queryByText("Old notes")).not.toBeInTheDocument());
    expect(calls.filter((c) => c.url.endsWith("/maps/trash/empty"))).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Empty trash" })).toBeDisabled();
  });

  it("can't empty an already empty trash", async () => {
    recordCalls(() => null);
    renderWithProviders(<AppRoutes />, "/maps?view=trash");
    expect(await screen.findByRole("button", { name: "Empty trash" })).toBeDisabled();
  });

  it("creates a folder and shows the maps inside it", async () => {
    const folder = { id: "f1", name: "Work", parent_id: null, created_at: "" };
    let folders: unknown[] = [];
    const calls = recordCalls((url, method) => {
      if (url.endsWith("/folders") && method === "POST") {
        folders = [folder];
        return { status: 201, body: folder };
      }
      if (url.endsWith("/folders")) return { status: 200, body: folders };
      if (url.includes("folder_id=f1")) return { status: 200, body: [map({ folder_id: "f1" })] };
      return null;
    });
    renderWithProviders(<AppRoutes />, "/maps");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "New folder" }));
    await user.type(await screen.findByRole("textbox", { name: "Name" }), "Work");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByRole("heading", { name: "Work" })).toBeInTheDocument();
    expect(await screen.findByText("Project plan")).toBeInTheDocument();
    expect(calls).toContainEqual({
      url: "/api/folders",
      method: "POST",
      body: { name: "Work", parent_id: null, team_id: null },
    });
  });

  it("starts a map from a template in the gallery", async () => {
    const template = {
      id: "t1",
      name: "SWOT analysis",
      category: "Strategy",
      description: "Four quadrants",
      is_builtin: true,
      is_skeleton: false,
      preview: blankSheet("SWOT analysis"),
    };
    const calls = recordCalls((url, method) => {
      if (url.endsWith("/templates")) return { status: 200, body: [template] };
      if (url.endsWith("/maps") && method === "POST") return { status: 201, body: map() };
      if (url.endsWith("/maps/m1")) return { status: 200, body: map() };
      return null;
    });
    renderWithProviders(<AppRoutes />, "/maps");
    const user = userEvent.setup();
    await user.click(
      (await screen.findAllByRole("button", { name: /new map/i }))[0] as HTMLElement,
    );
    expect(await screen.findByRole("img", { name: "SWOT analysis preview" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use SWOT analysis" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        url: "/api/maps",
        method: "POST",
        body: { title: "SWOT analysis", folder_id: null, template_id: "t1" },
      }),
    );
  });
});

describe("sheet tabs", () => {
  const two = [
    { id: "s1", map_id: "m1", title: "Sheet 1", position: 0, updated_at: "" },
    { id: "s2", map_id: "m1", title: "Ideas", position: 1, updated_at: "" },
  ];
  const second = sheetFrom({ Z: {} }, "Second sheet");

  it("saves the open sheet before switching to another", async () => {
    const order: string[] = [];
    await openEditor(undefined, (url, init) => {
      if (url.endsWith("/maps/m1/sheets")) return { status: 200, body: two };
      if (url.endsWith("/sheets/s1") && init?.method === "PUT") order.push("save s1");
      if (url.endsWith("/sheets/s2")) {
        order.push("load s2");
        return {
          status: 200,
          body: { ...two[1], revision: 2, content: second },
        };
      }
      return null;
    });
    act(() => {
      useDocStore.getState().commit("Edit", (d) => {
        const root = d.topics[d.rootTopicId];
        if (root) root.title = "Edited";
      });
    });
    await userEvent.click(screen.getByRole("button", { name: "Ideas" }));
    expect(await screen.findByRole("tree", { name: "Second sheet" })).toBeInTheDocument();
    expect(order).toEqual(["save s1", "load s2"]);
    expect(saved.at(-1)?.content.topics[saved.at(-1)?.content.rootTopicId ?? ""]?.title).toBe(
      "Edited",
    );
    expect(useDocStore.getState().revision).toBe(2);
  });

  it("adds and renames sheets", async () => {
    const calls: Call[] = [];
    await openEditor(undefined, (url, init) => {
      const method = init?.method ?? "GET";
      if (method !== "GET" || url.includes("/sheets/s3"))
        calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith("/maps/m1/sheets") && method === "POST")
        return {
          status: 201,
          body: { id: "s3", map_id: "m1", title: "Sheet 3", position: 2, updated_at: "" },
        };
      if (url.endsWith("/maps/m1/sheets")) return { status: 200, body: two };
      if (url.endsWith("/sheets/s1") && method === "PATCH")
        return { status: 200, body: { ...two[0], title: "Overview" } };
      if (url.endsWith("/sheets/s3"))
        return {
          status: 200,
          body: {
            id: "s3",
            map_id: "m1",
            title: "Sheet 3",
            position: 2,
            updated_at: "",
            revision: 1,
            content: blankSheet(),
          },
        };
      return null;
    });
    const user = userEvent.setup();
    await user.dblClick(screen.getByRole("button", { name: "Sheet 1" }));
    const input = screen.getByRole("textbox", { name: "Sheet name" });
    await user.clear(input);
    await user.type(input, "Overview{Enter}");
    expect(await screen.findByRole("button", { name: "Overview" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add sheet" }));
    expect(
      await screen.findByRole("button", { name: "Sheet 3", current: "page" }),
    ).toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "PATCH /api/sheets/s1",
      "POST /api/maps/m1/sheets",
      "GET /api/sheets/s3",
    ]);
  });
});

describe("version history", () => {
  it("previews a version and restores it", async () => {
    const version = {
      id: "v1",
      map_id: "m1",
      created_at: "2026-01-01T10:00:00Z",
      label: "Draft 1",
      is_auto: false,
    };
    const restoredContent = sheetFrom({ Old: {} }, "Restored root");
    let restored = false;
    const calls: string[] = [];
    await openEditor(undefined, (url, init) => {
      if (init?.method === "POST") calls.push(url);
      if (url.endsWith("/maps/m1/versions")) return { status: 200, body: [version] };
      if (url.endsWith("/versions/v1"))
        return {
          status: 200,
          body: {
            ...version,
            sheets: [{ id: "s1", title: "Sheet 1", position: 0, content: restoredContent }],
          },
        };
      if (url.endsWith("/versions/v1/restore")) {
        restored = true;
        return { status: 200, body: { revision: 5 } };
      }
      if (restored && url.endsWith("/sheets/s1") && !init?.method)
        return {
          status: 200,
          body: {
            id: "s1",
            map_id: "m1",
            title: "Sheet 1",
            position: 0,
            updated_at: "",
            revision: 5,
            content: restoredContent,
          },
        };
      return null;
    });
    const menu = await openMenu("Map menu");
    await userEvent.click(within(menu).getByRole("menuitem", { name: /version history/i }));
    const dialog = await screen.findByRole("dialog", { name: "Version history" });
    expect(
      await within(dialog).findByRole("img", { name: "Preview of Sheet 1" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Draft 1")).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Restore this version" }));
    const confirm = await screen.findByRole("dialog", { name: "Restore this version?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(useDocStore.getState().revision).toBe(5));
    expect(calls).toEqual(["/api/versions/v1/restore"]);
    expect(await screen.findByRole("tree", { name: "Restored root" })).toBeInTheDocument();
  });
});
