import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A fake prefers-color-scheme query whose answer the test can flip. */
function fakeSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    get matches() {
      return dark;
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal("matchMedia", () => query);
  return {
    set(next: boolean) {
      dark = next;
      listeners.forEach((fn) => fn());
    },
  };
}

/** The store reads the saved choice and the system setting when it loads. */
async function loadStore() {
  vi.resetModules();
  return (await import("@/store/uiStore")).useUiStore;
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("theme preference", () => {
  it("follows the system by default, including later changes", async () => {
    const system = fakeSystem(true);
    const store = await loadStore();
    expect(store.getState().themePreference).toBe("system");
    expect(store.getState().colorMode).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    system.set(false);
    expect(store.getState().colorMode).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("keeps a fixed choice whatever the system does, and remembers it", async () => {
    const system = fakeSystem(false);
    const store = await loadStore();
    store.getState().setThemePreference("dark");
    expect(store.getState().colorMode).toBe("dark");
    expect(localStorage.getItem("mf-theme")).toBe("dark");
    system.set(false);
    expect(store.getState().colorMode).toBe("dark");

    // A fresh load starts from the saved choice.
    const again = await loadStore();
    expect(again.getState().themePreference).toBe("dark");
    expect(again.getState().colorMode).toBe("dark");
  });

  it("goes back to following the system", async () => {
    localStorage.setItem("mf-theme", "light");
    const system = fakeSystem(true);
    const store = await loadStore();
    expect(store.getState().colorMode).toBe("light");
    store.getState().setThemePreference("system");
    expect(store.getState().colorMode).toBe("dark");
    expect(localStorage.getItem("mf-theme")).toBe("system");
    system.set(false);
    expect(store.getState().colorMode).toBe("light");
  });

  it("is chosen from the theme menu", async () => {
    fakeSystem(false);
    const store = await loadStore();
    const { ThemeMenu } = await import("@/components/ThemeMenu");
    const { render } = await import("@testing-library/react");
    render(<ThemeMenu />);
    const trigger = screen.getByRole("button", { name: "Theme: System" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const dark = await screen.findByRole("menuitemradio", { name: /dark/i });
    expect(screen.getByRole("menuitemradio", { name: /system/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await userEvent.click(dark);
    await waitFor(() => expect(store.getState().themePreference).toBe("dark"));
    expect(screen.getByRole("button", { name: "Theme: Dark" })).toBeInTheDocument();
  });
});

describe("accent colour", () => {
  it("defaults to Ember, saves a pick and puts it on the page", async () => {
    fakeSystem(false);
    const store = await loadStore();
    expect(store.getState().accent).toBe("ember");
    store.getState().setAccent("ocean");
    expect(store.getState().accent).toBe("ocean");
    expect(localStorage.getItem("mf-accent")).toBe("ocean");
    expect(document.documentElement.dataset.accent).toBe("ocean");
  });

  it("restores the saved accent and ignores unknown ones", async () => {
    fakeSystem(false);
    localStorage.setItem("mf-accent", "forest");
    let store = await loadStore();
    expect(store.getState().accent).toBe("forest");
    store.getState().setAccent("not-a-colour");
    expect(store.getState().accent).toBe("forest");
    localStorage.setItem("mf-accent", "plaid");
    store = await loadStore();
    expect(store.getState().accent).toBe("ember");
  });

  it("can be picked from the Settings swatches", async () => {
    fakeSystem(false);
    await loadStore();
    const { AccentPicker } = await import("@/components/AccentPicker");
    const { render } = await import("@testing-library/react");
    render(<AccentPicker />);
    await userEvent.click(screen.getByRole("radio", { name: "Violet" }));
    expect(screen.getByRole("radio", { name: "Violet" })).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.dataset.accent).toBe("violet");
  });
});
