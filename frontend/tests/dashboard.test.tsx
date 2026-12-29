import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "@/app/routes";
import { blankSheet } from "@/store/topicOps";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

const maps = [
  {
    id: "m1",
    title: "Project plan",
    folder_id: null,
    thumbnail_path: null,
    is_starred: true,
    archived_at: null,
    deleted_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    revision: 1,
  },
];

const sheetResponse = {
  id: "s1",
  map_id: "m1",
  title: "Sheet 1",
  position: 0,
  updated_at: "2026-01-02T00:00:00Z",
  revision: 1,
  content: blankSheet("Project plan"),
};

describe("dashboard", () => {
  it("lists maps and switches to list layout", async () => {
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      return { status: 200, body: maps };
    });
    renderWithProviders(<AppRoutes />, "/maps");
    expect(await screen.findByText("Project plan")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /list view/i }));
    expect(screen.getByRole("button", { name: /list view/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows words found inside an attached file, linking to its topic", async () => {
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.includes("/api/search"))
        return {
          status: 200,
          body: [
            {
              map_id: "m1",
              map_title: "Project plan",
              sheet_id: "s1",
              sheet_title: "Sheet 1",
              topic_id: "t_a",
              text: "The landlord repaints",
              file: "lease.pdf",
            },
          ],
        };
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/maps");
    await userEvent.setup().type(await screen.findByLabelText(/search maps/i), "landlord");
    const hit = await screen.findByRole("link", { name: /lease\.pdf.*landlord repaints/ });
    expect(hit).toHaveAttribute("href", "/maps/m1?sheet=s1&topic=t_a");
  });

  it("passes search and view filters to the API", async () => {
    const fetchSpy = mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/maps");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/search maps/i), "plan");
    await user.click(screen.getByRole("button", { name: "Trash" }));
    await waitFor(() =>
      expect(
        fetchSpy.mock.calls.some(
          ([u]) => String(u).includes("view=trash") && String(u).includes("q=plan"),
        ),
      ).toBe(true),
    );
  });

  it("creates a map and opens it", async () => {
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.endsWith("/maps") && init?.method === "POST") return { status: 201, body: maps[0] };
      if (url.endsWith("/maps/m1")) return { status: 200, body: maps[0] };
      if (url.endsWith("/maps/m1/sheets")) return { status: 200, body: [sheetResponse] };
      if (url.endsWith("/sheets/s1")) return { status: 200, body: sheetResponse };
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/maps");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /create your first map/i }));
    await user.click(await screen.findByRole("tab", { name: "Blank" }));
    await user.click(screen.getByRole("button", { name: /blank map/i }));
    expect(await screen.findByRole("tree", { name: "Project plan" })).toBeInTheDocument();
  });
});
