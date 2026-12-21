import { act, screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { EditorPage } from "@/pages/EditorPage";
import type { SheetContent } from "@/types/sheet";
import { sheetFrom } from "./fixtures";
import { mockFetch, renderWithProviders } from "./utils";

/** Requests the editor made that the harness doesn't serve itself. */
export type ExtraRoute = (
  url: string,
  init?: RequestInit,
) => { status: number; body?: unknown } | null;

const mapSummary = {
  id: "m1",
  title: "Trip",
  folder_id: null,
  thumbnail_path: null,
  is_starred: false,
  archived_at: null,
  deleted_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  revision: 1,
};

export let saved: { content: SheetContent; revision: number }[] = [];

export function serve(content: SheetContent, extra?: ExtraRoute) {
  saved = [];
  return mockFetch((url, init) => {
    const handled = extra?.(url, init);
    if (handled) return handled;
    if (url.endsWith("/maps/m1")) return { status: 200, body: mapSummary };
    if (url.endsWith("/maps/m1/sheets")) return { status: 200, body: [{ id: "s1" }] };
    if (url.endsWith("/sheets/s1") && init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as { content: SheetContent; revision: number };
      saved.push(body);
      return { status: 200, body: { revision: body.revision + 1, updated_at: "" } };
    }
    if (url.endsWith("/sheets/s1")) {
      return {
        status: 200,
        body: {
          id: "s1",
          map_id: "m1",
          title: "Sheet 1",
          position: 0,
          updated_at: "",
          revision: 1,
          content,
        },
      };
    }
    return { status: 404 };
  });
}

export async function openEditor(
  content = sheetFrom({ A: { A1: {} }, B: {} }, "Trip"),
  extra?: ExtraRoute,
) {
  serve(content, extra);
  renderWithProviders(
    <Routes>
      <Route path="/maps/:mapId" element={<EditorPage />} />
    </Routes>,
    "/maps/m1",
  );
  const canvas = await screen.findByRole("application");
  // findByRole can resolve mid-commit: let pending effects and fetches settle so the
  // test's first action isn't undone by start-up work that runs after it.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return canvas;
}
