import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "@/app/routes";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

const team = {
  id: "t1",
  name: "Design",
  role: "owner",
  member_count: 2,
  created_at: "2026-01-01T00:00:00Z",
};

const teamMap = {
  id: "m9",
  title: "Roadmap",
  folder_id: null,
  team_id: "t1",
  thumbnail_path: null,
  is_starred: false,
  archived_at: null,
  deleted_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
  revision: 1,
  role: "editor",
  owner_name: "Friend",
};

const members = [
  { user_id: "u1", display_name: "Me", email: "me@example.com", role: "owner" },
  { user_id: "u2", display_name: "Friend", email: "friend@example.com", role: "member" },
];

describe("teams", () => {
  it("shows a team's maps and folders, and its owner adds people", async () => {
    const spy = mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.endsWith("/api/teams")) return { status: 200, body: [team] };
      if (url.endsWith("/teams/t1/members") && init?.method === "POST") {
        return {
          status: 201,
          body: [
            ...members,
            { user_id: "u3", display_name: "Sam", email: "sam@example.com", role: "member" },
          ],
        };
      }
      if (url.endsWith("/teams/t1/members")) return { status: 200, body: members };
      if (url.includes("/folders?team_id=t1")) {
        return {
          status: 200,
          body: [
            {
              id: "f1",
              name: "Specs",
              parent_id: null,
              team_id: "t1",
              created_at: "2026-01-01T00:00:00Z",
            },
          ],
        };
      }
      if (url.includes("/maps?") && url.includes("team_id=t1")) {
        return { status: 200, body: [teamMap] };
      }
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/maps?team=t1");

    expect(await screen.findByRole("heading", { name: "Design" })).toBeInTheDocument();
    expect(await screen.findByText("Roadmap")).toBeInTheDocument();
    expect(screen.getByText(/Friend's$/)).toBeInTheDocument();
    expect(screen.getByText("1 map · 2 members")).toBeInTheDocument();
    expect(await screen.findByText("Design folders")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Specs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Design/ })).toHaveAttribute("aria-current", "page");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Manage team" }));
    const dialog = await screen.findByRole("dialog");
    const list = await within(dialog).findByRole("list", { name: "Members" });
    expect(within(list).getByText("friend@example.com")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Email of the person to add"), "sam@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => {
      const post = spy.mock.calls.find(
        ([u, init]) => String(u).endsWith("/teams/t1/members") && init?.method === "POST",
      );
      expect(JSON.parse(String(post?.[1]?.body))).toEqual({
        email: "sam@example.com",
        role: "member",
      });
    });
  });

  it("makes a new team from the sidebar and opens it", async () => {
    let made = false;
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.endsWith("/api/teams") && init?.method === "POST") {
        made = true;
        return { status: 201, body: { ...team, name: "Ops", id: "t2", member_count: 1 } };
      }
      if (url.endsWith("/api/teams")) {
        return {
          status: 200,
          body: made ? [{ ...team, name: "Ops", id: "t2", member_count: 1 }] : [],
        };
      }
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/maps");
    const user = userEvent.setup();
    expect(await screen.findByText(/Make a team to share/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New team" }));
    await user.type(await screen.findByLabelText("Team name"), "Ops");
    await user.click(screen.getByRole("button", { name: "Create team" }));
    expect(await screen.findByRole("heading", { name: "Ops" })).toBeInTheDocument();
    expect(await screen.findByText(/No maps in this team yet/)).toBeInTheDocument();
  });
});
