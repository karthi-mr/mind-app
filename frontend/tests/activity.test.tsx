import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ActivityFeed } from "@/features/dashboard/ActivityFeed";
import { mockFetch, renderWithProviders } from "./utils";

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  map_id: "m1",
  map_title: "Roadmap",
  sheet_id: "s1",
  sheet_title: "Sheet 1",
  user_id: "u2",
  user_name: "Sam Lee",
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-20T10:04:00Z",
  items: ["Added “Budget”"],
  added: 1,
  removed: 0,
  edited: 0,
  is_undo: false,
  undone_at: null,
  undone_by: null,
  can_undo: false,
  ...over,
});

describe("activity", () => {
  it("lists changes across maps and can hide your own", async () => {
    const asked: string[] = [];
    mockFetch((url) => {
      if (url.includes("/api/activity")) {
        asked.push(url);
        return {
          status: 200,
          body: url.includes("others_only")
            ? [item("a")]
            : [item("a"), item("b", { user_name: "Me", items: ["Changed the theme"] })],
        };
      }
      return { status: 404 };
    });
    renderWithProviders(<ActivityFeed />);
    expect(await screen.findByText("Changed the theme")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Roadmap" })[0]).toHaveAttribute(
      "href",
      "/maps/m1?sheet=s1",
    );
    await userEvent.click(screen.getByLabelText("Only other people's changes"));
    await waitFor(() => expect(screen.queryByText("Changed the theme")).toBeNull());
    expect(asked.at(-1)).toContain("others_only=true");
  });
});
