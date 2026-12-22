/** Phase 9: share links (owner dialog) and the public read-only viewer. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Route, Routes } from "react-router-dom";
import { type ShareLink, embedCode, shareState } from "@/api/share";
import { PublicMapPage } from "@/pages/PublicMapPage";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";
import { mockFetch, renderWithProviders } from "./utils";

const link = (over: Partial<ShareLink> = {}): ShareLink => ({
  id: "sh1",
  token: "tok_abc",
  has_password: false,
  expires_at: null,
  revoked_at: null,
  created_at: "2026-02-01T10:00:00Z",
  ...over,
});

// userEvent.setup() installs its own clipboard stub; read copied text back from it.
afterEach(() => vi.unstubAllGlobals());

describe("shareState", () => {
  it("tells active, revoked and expired links apart", () => {
    const now = Date.parse("2026-03-01T00:00:00Z");
    expect(shareState(link(), now)).toBe("active");
    expect(shareState(link({ revoked_at: "2026-02-02T00:00:00Z" }), now)).toBe("revoked");
    expect(shareState(link({ expires_at: "2026-02-15T00:00:00Z" }), now)).toBe("expired");
    expect(shareState(link({ expires_at: "2026-04-01T00:00:00Z" }), now)).toBe("active");
  });
});

describe("share dialog", () => {
  it("creates a password link, copies it, lists it and turns it off", async () => {
    const user = userEvent.setup();
    let links: ShareLink[] = [
      link({ id: "old", token: "gone", revoked_at: "2026-01-02T00:00:00Z" }),
    ];
    const posts: unknown[] = [];
    await openEditor(sheetFrom({ A: {} }, "Trip"), (url, init) => {
      if (url.endsWith("/maps/m1/shares") && init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        const made = link({ has_password: true, expires_at: "2099-02-08T10:00:00Z" });
        links = [made, ...links];
        return { status: 201, body: made };
      }
      if (url.endsWith("/maps/m1/shares")) return { status: 200, body: links };
      if (url.endsWith("/shares/sh1") && init?.method === "DELETE") {
        links = links.map((l) =>
          l.id === "sh1" ? { ...l, revoked_at: "2026-02-02T00:00:00Z" } : l,
        );
        return { status: 200, body: links[0] };
      }
      return null;
    });

    await user.click(screen.getByRole("button", { name: "Map menu" }));
    await user.click(await screen.findByRole("menuitem", { name: /Share link/ }));
    const dialog = await screen.findByRole("dialog", { name: "Share a read-only link" });
    expect(await within(dialog).findByText("No active links.")).toBeInTheDocument();
    expect(within(dialog).getByText("1 earlier link no longer works.")).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByRole("combobox"), "7");
    await user.click(within(dialog).getByRole("checkbox", { name: "Require a password" }));
    await user.type(within(dialog).getByLabelText("Link password"), "open sesame");
    await user.click(within(dialog).getByRole("button", { name: "Create link and copy it" }));

    await waitFor(() => expect(posts).toEqual([{ password: "open sesame", expires_in_days: 7 }]));
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/s/tok_abc`),
    );
    const field = await within(dialog).findByLabelText("Share link");
    expect(field).toHaveValue(`${window.location.origin}/s/tok_abc`);
    expect(within(dialog).getByLabelText("Password protected")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Turn off" }));
    expect(await within(dialog).findByText("No active links.")).toBeInTheDocument();
    expect(within(dialog).getByText("2 earlier links no longer work.")).toBeInTheDocument();
  });

  it("refuses a password shorter than 4 characters", async () => {
    const user = userEvent.setup();
    const posts: unknown[] = [];
    await openEditor(sheetFrom({ A: {} }, "Trip"), (url, init) => {
      if (url.endsWith("/maps/m1/shares") && init?.method === "POST") {
        posts.push(init.body);
        return { status: 201, body: link() };
      }
      if (url.endsWith("/maps/m1/shares")) return { status: 200, body: [] };
      return null;
    });
    await user.click(screen.getByRole("button", { name: "Map menu" }));
    await user.click(await screen.findByRole("menuitem", { name: /Share link/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox", { name: "Require a password" }));
    await user.type(within(dialog).getByLabelText("Link password"), "abc");
    await user.click(within(dialog).getByRole("button", { name: "Create link and copy it" }));
    expect(posts).toEqual([]);
  });
});

const publicMap = {
  title: "Shared plan",
  updated_at: "2026-02-01T00:00:00Z",
  sheets: [
    { id: "p1", title: "Overview", content: sheetFrom({ Goals: {}, Risks: {} }, "Shared plan") },
    { id: "p2", title: "Details", content: sheetFrom({ Budget: {} }, "Details root") },
  ],
};

function openPublic(query = "") {
  renderWithProviders(
    <Routes>
      <Route path="/s/:token" element={<PublicMapPage />} />
    </Routes>,
    `/s/tok_abc${query}`,
  );
}

describe("embedding", () => {
  it("builds iframe code for the share link, escaping the title", () => {
    const code = embedCode("tok_abc", 'Plan "A" <b>');
    expect(code).toContain(`src="${window.location.origin}/s/tok_abc?embed=1"`);
    expect(code).toContain('title="Plan &quot;A&quot; &lt;b&gt;"');
    expect(code).not.toContain("<b>");
  });

  it("shows only the map and a link out in embed mode", async () => {
    mockFetch((url) =>
      url.endsWith("/api/public/tok_abc") ? { status: 200, body: publicMap } : { status: 404 },
    );
    openPublic("?embed=1");
    expect(await screen.findByText("Goals")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Shared plan" })).not.toBeInTheDocument();
    expect(screen.queryByText("View only")).not.toBeInTheDocument();
    const out = screen.getByRole("link", { name: /Shared plan/ });
    expect(out).toHaveAttribute("href", `${window.location.origin}/s/tok_abc`);
    expect(out).toHaveAttribute("target", "_blank");
  });

  it("sends embedded viewers of a password link to the full page", async () => {
    mockFetch(() => ({
      status: 401,
      body: { error: { code: "password_required", message: "Protected" } },
    }));
    openPublic("?embed=1");
    expect(
      await screen.findByRole("link", { name: /Open it to enter the password/ }),
    ).toHaveAttribute("href", `${window.location.origin}/s/tok_abc`);
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  });
});

describe("public viewer", () => {
  it("shows the map read-only and switches sheets", async () => {
    const user = userEvent.setup();
    const fetchSpy = mockFetch((url) =>
      url.endsWith("/api/public/tok_abc") ? { status: 200, body: publicMap } : { status: 404 },
    );
    openPublic();
    expect(await screen.findByRole("heading", { name: "Shared plan" })).toBeInTheDocument();
    expect(screen.getByText("View only")).toBeInTheDocument();
    expect(screen.getByText("Goals")).toBeInTheDocument();
    // No editing affordances: no collapse toggles, no editor canvas.
    expect(screen.queryByRole("application")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Collapse|Expand/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Details" }));
    expect(await screen.findByText("Budget")).toBeInTheDocument();
    expect(screen.queryByText("Goals")).not.toBeInTheDocument();
    // The viewer never talks to the signed-in API.
    const urls = fetchSpy.mock.calls.map(([u]) => String(u));
    expect(urls.every((u) => u.startsWith("/api/public/"))).toBe(true);
  });

  it("asks for the password, rejects a wrong one, then opens", async () => {
    const user = userEvent.setup();
    let unlocked = false;
    mockFetch((url, init) => {
      if (url.endsWith("/api/public/tok_abc/unlock")) {
        const { password } = JSON.parse(String(init?.body)) as { password: string };
        if (password !== "open sesame") {
          return {
            status: 401,
            body: { error: { code: "wrong_password", message: "That password isn't right" } },
          };
        }
        unlocked = true;
        return { status: 204 };
      }
      if (url.endsWith("/api/public/tok_abc")) {
        return unlocked
          ? { status: 200, body: publicMap }
          : {
              status: 401,
              body: { error: { code: "password_required", message: "Protected" } },
            };
      }
      return { status: 404 };
    });
    openPublic();
    const field = await screen.findByLabelText("Password");
    await user.type(field, "nope");
    await user.click(screen.getByRole("button", { name: "View map" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That password isn't right");

    await user.clear(field);
    await user.type(field, "open sesame");
    await user.click(screen.getByRole("button", { name: "View map" }));
    expect(await screen.findByRole("heading", { name: "Shared plan" })).toBeInTheDocument();
  });

  it("explains a link that no longer works", async () => {
    mockFetch(() => ({
      status: 404,
      body: { error: { code: "not_found", message: "gone" } },
    }));
    openPublic();
    expect(await screen.findByText("This link isn't available")).toBeInTheDocument();
  });
});
