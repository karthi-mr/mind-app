import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/AppShell";
import {
  APP_VERSION,
  RELEASES,
  compareVersions,
  hasUnseenRelease,
} from "@/features/whatsnew/releases";
import { WhatsNewPage } from "@/pages/WhatsNewPage";
import pkg from "../package.json";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

describe("releases", () => {
  it("starts with the app's version, the one in package.json", () => {
    expect(APP_VERSION).toBe(pkg.version);
  });

  it("lists each version once, newest first, each with notes", () => {
    const versions = RELEASES.map((r) => r.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (let i = 1; i < RELEASES.length; i++) {
      expect(compareVersions(versions[i - 1] as string, versions[i] as string)).toBeGreaterThan(0);
      expect(
        (RELEASES[i - 1] as { date: string }).date >= (RELEASES[i] as { date: string }).date,
      ).toBe(true);
    }
    for (const r of RELEASES) {
      expect(r.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.items.length).toBeGreaterThan(0);
    }
    expect(versions.at(-1)).toBe("0.0.1");
  });

  it("compares versions by number, not as text", () => {
    expect(compareVersions("0.0.10", "0.0.9")).toBeGreaterThan(0);
    expect(compareVersions("0.1.0", "0.0.16")).toBeGreaterThan(0);
    expect(compareVersions("0.0.16", "0.0.16")).toBe(0);
  });
});

describe("What's new", () => {
  beforeEach(() => {
    localStorage.clear();
    mockFetch((url) =>
      url.endsWith("/auth/me") ? { status: 200, body: sampleUser } : { status: 200, body: [] },
    );
  });

  const renderApp = (path: string) =>
    renderWithProviders(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/maps" element={<div>Maps</div>} />
          <Route path="/whats-new" element={<WhatsNewPage />} />
        </Route>
      </Routes>,
      path,
    );

  it("shows every version with its notes, the current one marked", () => {
    renderApp("/whats-new");
    const versions = screen.getByRole("list", { name: "Versions" });
    const articles = within(versions).getAllByRole("article");
    expect(articles).toHaveLength(RELEASES.length);
    const newest = articles[0] as HTMLElement;
    expect(within(newest).getByRole("heading", { level: 2 })).toHaveTextContent(APP_VERSION);
    expect(within(newest).getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("Phase 10")).toBeInTheDocument();
  });

  it("marks the account menu until What's new has been opened", async () => {
    expect(hasUnseenRelease()).toBe(true);
    renderApp("/maps");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Account menu (what's new)" }));
    await user.click(
      await screen.findByRole("menuitem", { name: new RegExp(`What's new.*v${APP_VERSION}`) }),
    );
    expect(await screen.findByRole("heading", { name: "What's new" })).toBeInTheDocument();
    expect(hasUnseenRelease()).toBe(false);
    expect(await screen.findByRole("button", { name: "Account menu" })).toBeInTheDocument();
  });
});
