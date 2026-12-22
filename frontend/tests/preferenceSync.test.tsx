import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockFetch, sampleUser } from "./utils";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

/** Fresh store and sync hook that share one module registry. */
async function load() {
  vi.resetModules();
  const { useUiStore } = await import("@/store/uiStore");
  const { usePreferenceSync } = await import("@/lib/preferenceSync");
  return { useUiStore, usePreferenceSync };
}

function patches(spy: ReturnType<typeof mockFetch>) {
  return spy.mock.calls
    .filter(([url, init]) => String(url).endsWith("/auth/preferences") && init?.method === "PATCH")
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("preferences on the account", () => {
  it("applies the account's theme and accent in a new browser", async () => {
    const spy = mockFetch(() => ({ status: 200, body: sampleUser }));
    const { useUiStore, usePreferenceSync } = await load();
    const user = {
      ...sampleUser,
      preferences: { theme: "dark" as const, accent: "forest", task_reminders: true },
    };
    renderHook(() => usePreferenceSync(user), { wrapper });
    expect(useUiStore.getState().themePreference).toBe("dark");
    expect(useUiStore.getState().accent).toBe("forest");
    expect(document.documentElement.dataset.accent).toBe("forest");
    expect(patches(spy)).toEqual([]);
  });

  it("saves this browser's choice when the account has none, then later changes", async () => {
    const spy = mockFetch(() => ({ status: 200, body: sampleUser }));
    const { useUiStore, usePreferenceSync } = await load();
    useUiStore.getState().setAccent("ocean");
    const user = {
      ...sampleUser,
      preferences: { theme: null, accent: null, task_reminders: true },
    };
    renderHook(() => usePreferenceSync(user), { wrapper });
    // Only the accent was picked here; the theme is still the default, so it isn't sent.
    await waitFor(() => expect(patches(spy)).toEqual([{ accent: "ocean" }]));

    act(() => useUiStore.getState().setAccent("violet"));
    await waitFor(() => expect(patches(spy)).toHaveLength(2));
    expect(patches(spy)[1]).toEqual({ accent: "violet" });
  });

  it("doesn't send a fresh browser's defaults to the account", async () => {
    const spy = mockFetch(() => ({ status: 200, body: sampleUser }));
    const { usePreferenceSync } = await load();
    const user = {
      ...sampleUser,
      preferences: { theme: null, accent: null, task_reminders: true },
    };
    renderHook(() => usePreferenceSync(user), { wrapper });
    await new Promise((r) => setTimeout(r, 20));
    expect(patches(spy)).toEqual([]);
  });

  it("does nothing when signed out", async () => {
    const spy = mockFetch(() => ({ status: 200, body: sampleUser }));
    const { useUiStore, usePreferenceSync } = await load();
    renderHook(() => usePreferenceSync(null), { wrapper });
    act(() => useUiStore.getState().setAccent("ruby"));
    expect(patches(spy)).toEqual([]);
  });
});
