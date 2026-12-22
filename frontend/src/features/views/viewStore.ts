/** Which view of the open sheet is showing, plus per-session view state (not saved in the map). */
import { create } from "zustand";

export type MainView = "map" | "outline" | "gantt" | "board" | "brainstorm" | "table";

export interface FilterState {
  markers: string[];
  labels: string[];
}

export interface FindState {
  open: boolean;
  query: string;
  replacement: string;
  matchCase: boolean;
  /** Index of the current match in the match list. */
  index: number;
}

interface ViewState {
  view: MainView;
  zen: boolean;
  /** Presentation mode is open. */
  pitch: boolean;
  /** Study mode is open on this topic's branch. */
  study: string | null;
  /** Topic shown as if it were the central topic, or null for the whole map. */
  drillRoot: string | null;
  filter: FilterState;
  find: FindState;
  minimap: boolean;
  setView: (view: MainView) => void;
  setZen: (zen: boolean) => void;
  setPitch: (pitch: boolean) => void;
  setStudy: (topicId: string | null) => void;
  setDrillRoot: (id: string | null) => void;
  setFilter: (filter: FilterState) => void;
  setFind: (patch: Partial<FindState>) => void;
  setMinimap: (on: boolean) => void;
  /** Back to defaults when another map opens (keeps the minimap preference). */
  reset: () => void;
}

const EMPTY_FIND: FindState = {
  open: false,
  query: "",
  replacement: "",
  matchCase: false,
  index: 0,
};

function initialMinimap(): boolean {
  try {
    return localStorage.getItem("mf-minimap") !== "off";
  } catch {
    return true;
  }
}

export const useViewStore = create<ViewState>()((set) => ({
  view: "map",
  zen: false,
  pitch: false,
  study: null,
  drillRoot: null,
  filter: { markers: [], labels: [] },
  find: EMPTY_FIND,
  minimap: initialMinimap(),
  setView: (view) => set({ view }),
  setZen: (zen) => set({ zen }),
  setPitch: (pitch) => set({ pitch }),
  setStudy: (study) => set({ study }),
  setDrillRoot: (drillRoot) => set({ drillRoot }),
  setFilter: (filter) => set({ filter }),
  setFind: (patch) => set((s) => ({ find: { ...s.find, ...patch } })),
  setMinimap: (minimap) => {
    try {
      localStorage.setItem("mf-minimap", minimap ? "on" : "off");
    } catch {
      /* ignore */
    }
    set({ minimap });
  },
  reset: () =>
    set({
      view: "map",
      zen: false,
      pitch: false,
      study: null,
      drillRoot: null,
      filter: { markers: [], labels: [] },
      find: EMPTY_FIND,
    }),
}));

export const filterActive = (f: FilterState) => f.markers.length > 0 || f.labels.length > 0;
