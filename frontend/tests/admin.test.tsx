import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { formatBytes } from "@/api/admin";
import { AppRoutes } from "@/app/routes";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

const stats = {
  users: 2,
  disabled_users: 0,
  admins: 1,
  maps: 5,
  maps_in_trash: 1,
  teams: 1,
  storage_bytes: 3 * 1024 * 1024,
};

const account = (over: Record<string, unknown>) => ({
  id: "u2",
  email: "friend@example.com",
  display_name: "Friend",
  created_at: "2026-01-01T00:00:00Z",
  is_admin: false,
  disabled_at: null,
  map_count: 3,
  storage_bytes: 2048,
  last_edited_at: "2026-12-01T00:00:00Z",
  ...over,
});

describe("administration", () => {
  it("lists accounts and disables one", async () => {
    let disabled: string | null = null;
    const patches: unknown[] = [];
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: { ...sampleUser, is_admin: true } };
      if (url.endsWith("/admin/stats")) return { status: 200, body: stats };
      if (url.endsWith("/admin/backups")) return { status: 404 };
      if (url.includes("/admin/users/u2") && init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)));
        disabled = "2026-12-22T00:00:00Z";
        return { status: 200, body: account({ disabled_at: disabled }) };
      }
      if (url.includes("/admin/users"))
        return {
          status: 200,
          body: [
            account({
              id: sampleUser.id,
              email: sampleUser.email,
              display_name: sampleUser.display_name,
              is_admin: true,
            }),
            account({ disabled_at: disabled }),
          ],
        };
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/admin");
    expect(await screen.findByText("3.0 MB")).toBeInTheDocument();
    const row = (await screen.findByText("friend@example.com")).closest("tr") as HTMLElement;
    expect(within(row).getByText("2.0 KB")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(within(row).getByRole("button", { name: "Disable friend@example.com" }));
    await user.click(await screen.findByRole("button", { name: "Disable account" }));
    await waitFor(() => expect(patches).toEqual([{ disabled: true }]));
    expect(await screen.findByText("Disabled")).toBeInTheDocument();
    // There's nothing to change on your own row.
    const mine = screen.getByText("(you)").closest("tr") as HTMLElement;
    expect(within(mine).queryByRole("button")).toBeNull();
  });

  it("shows the latest backup, and warns when one failed", async () => {
    const backups = {
      enabled: true,
      every_hours: 24,
      keep: 14,
      overdue: false,
      last_error: null as string | null,
      items: [{ name: "mindforge-1.dump", created_at: "2026-12-22T00:00:00Z", size: 2048 }],
    };
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: { ...sampleUser, is_admin: true } };
      if (url.endsWith("/admin/stats")) return { status: 200, body: stats };
      if (url.endsWith("/admin/backups")) return { status: 200, body: backups };
      return { status: 200, body: [] };
    });
    const { unmount } = renderWithProviders(<AppRoutes />, "/admin");
    expect(await screen.findByText(/2\.0 KB/)).toBeInTheDocument();
    expect(screen.getByText(/saved every day/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    unmount();
    backups.last_error = "the database couldn't be read";
    renderWithProviders(<AppRoutes />, "/admin");
    expect(await screen.findByRole("alert")).toHaveTextContent(/The last backup failed: the data/);
  });

  it("sends everyone else back to the dashboard", async () => {
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.includes("/admin/")) return { status: 403, body: { error: { code: "forbidden" } } };
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/admin");
    await waitFor(() => expect(screen.queryByText("Administration")).toBeNull());
    expect((await screen.findAllByRole("button", { name: /new map/i })).length).toBeGreaterThan(0);
  });
});

describe("formatBytes", () => {
  it("rounds to a readable unit", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(200 * 1024 * 1024)).toBe("200 MB");
  });
});
