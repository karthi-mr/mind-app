import { create } from "zustand";
import type { TopicStyle } from "@/types/sheet";

export type ColorMode = "light" | "dark";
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
  colorMode: ColorMode;
  dashboardLayout: DashboardLayout;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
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

function initialMode(): ColorMode {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function applyMode(mode: ColorMode): void {
  document.documentElement.classList.toggle("dark", mode === "dark");
  try {
    localStorage.setItem("mf-theme", mode);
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

export const useUiStore = create<UiState>()((set, get) => ({
  colorMode: initialMode(),
  dashboardLayout: initialLayout(),
  setColorMode: (mode) => {
    applyMode(mode);
    set({ colorMode: mode });
  },
  toggleColorMode: () => get().setColorMode(get().colorMode === "dark" ? "light" : "dark"),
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
