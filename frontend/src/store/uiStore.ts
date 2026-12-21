import { create } from "zustand";
import type { TopicStyle } from "@/types/sheet";

export type ColorMode = "light" | "dark";
/** What the user chose: follow the operating system, or always light or dark. */
export type ThemePreference = "system" | ColorMode;
export type DashboardLayout = "grid" | "list";
export type InspectorTab = "style" | "theme" | "structure" | "topic" | "notes";
/** Sections of the Topic tab that can be scrolled to and focused from the canvas. */
export type InspectorSection =
  "markers" | "labels" | "link" | "image" | "attachments" | "equation" | "task" | "comments";

export interface InspectorFocus {
  section: InspectorSection | "notes";
  /** Changes on every request, so asking for the same section twice still focuses it. */
  nonce: number;
}

interface UiState {
  /** The colours in use now (resolved from the preference). */
  colorMode: ColorMode;
  themePreference: ThemePreference;
  dashboardLayout: DashboardLayout;
  setThemePreference: (preference: ThemePreference) => void;
  /** Choose light or dark explicitly. */
  setColorMode: (mode: ColorMode) => void;
  setDashboardLayout: (layout: DashboardLayout) => void;
  inspectorOpen: boolean;
  inspectorTab: InspectorTab;
  inspectorFocus: InspectorFocus | null;
  setInspectorOpen: (open: boolean) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  /** Open the inspector on a tab, optionally scrolling to and focusing a section. */
  openInspector: (tab: InspectorTab, section?: InspectorSection | "notes") => void;
  /** Style copied with "Copy style", for "Paste style". */
  copiedStyle: TopicStyle | null;
  setCopiedStyle: (style: TopicStyle | null) => void;
  /** Format painter: while set, clicking a topic gives it this style. */
  painter: { style: TopicStyle; sticky: boolean } | null;
  setPainter: (painter: UiState["painter"]) => void;
}

function initialInspectorOpen(): boolean {
  try {
    return localStorage.getItem("mf-inspector") !== "closed";
  } catch {
    return true;
  }
}

function saveInspectorOpen(open: boolean): void {
  try {
    localStorage.setItem("mf-inspector", open ? "open" : "closed");
  } catch {
    /* ignore */
  }
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

function systemMode(): ColorMode {
  try {
    return window.matchMedia?.(DARK_QUERY).matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

function initialPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem("mf-theme");
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

export const resolveMode = (preference: ThemePreference): ColorMode =>
  preference === "system" ? systemMode() : preference;

function applyMode(mode: ColorMode): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", mode === "dark");
  document.documentElement.style.colorScheme = mode;
}

function savePreference(preference: ThemePreference): void {
  try {
    localStorage.setItem("mf-theme", preference);
  } catch {
    /* storage unavailable (private mode) */
  }
}

function initialLayout(): DashboardLayout {
  try {
    return localStorage.getItem("mf-dashboard-layout") === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

const startPreference = initialPreference();

export const useUiStore = create<UiState>()((set, get) => ({
  colorMode: resolveMode(startPreference),
  themePreference: startPreference,
  dashboardLayout: initialLayout(),
  setThemePreference: (preference) => {
    savePreference(preference);
    const mode = resolveMode(preference);
    applyMode(mode);
    set({ themePreference: preference, colorMode: mode });
  },
  setColorMode: (mode) => get().setThemePreference(mode),
  setDashboardLayout: (layout) => {
    try {
      localStorage.setItem("mf-dashboard-layout", layout);
    } catch {
      /* ignore */
    }
    set({ dashboardLayout: layout });
  },
  inspectorOpen: initialInspectorOpen(),
  inspectorTab: "topic",
  inspectorFocus: null,
  setInspectorOpen: (open) => {
    saveInspectorOpen(open);
    set({ inspectorOpen: open });
  },
  setInspectorTab: (tab) => set({ inspectorTab: tab }),
  copiedStyle: null,
  setCopiedStyle: (copiedStyle) => set({ copiedStyle }),
  painter: null,
  setPainter: (painter) => set({ painter }),
  openInspector: (tab, section) => {
    saveInspectorOpen(true);
    set({
      inspectorOpen: true,
      inspectorTab: tab,
      inspectorFocus: section ? { section, nonce: Date.now() + Math.random() } : null,
    });
  },
}));

// Follow the operating system's light/dark setting live while the preference is "system".
if (typeof window !== "undefined" && window.matchMedia) {
  applyMode(useUiStore.getState().colorMode);
  const query = window.matchMedia(DARK_QUERY);
  const onChange = () => {
    const { themePreference } = useUiStore.getState();
    if (themePreference !== "system") return;
    const mode = systemMode();
    applyMode(mode);
    useUiStore.setState({ colorMode: mode });
  };
  query.addEventListener?.("change", onChange);
}
