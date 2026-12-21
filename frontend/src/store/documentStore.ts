/**
 * The open sheet. Every content change goes through `commit`, which records Immer patches
 * and their inverses so undo/redo is cheap (history limit: HISTORY_LIMIT entries).
 */
import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from "immer";
import { create } from "zustand";
import type { SheetContent } from "@/types/sheet";

enablePatches();

export const HISTORY_LIMIT = 200;

export interface HistoryEntry {
  label: string;
  patches: Patch[];
  inverse: Patch[];
  selectionBefore: string[];
  selectionAfter: string[];
  /** Consecutive commits with the same key (within COALESCE_MS) merge into one undo step. */
  coalesce?: string;
  at: number;
}

export interface CommitOptions {
  /** e.g. `notes:t_1`: typing, slider drags and resizes become a single undo step. */
  coalesce?: string;
  /** Merge with the previous same-key step however long ago it was (a streamed AI run). */
  sticky?: boolean;
}

export const COALESCE_MS = 1500;

export type SelectMode = "replace" | "toggle" | "add";

/** A selected non-topic item: relationship lines and boundaries. */
export interface ItemRef {
  kind: "relationship" | "boundary";
  id: string;
}

export interface LoadArgs {
  mapId: string;
  sheetId: string;
  sheet: SheetContent;
  revision: number;
}

interface DocState {
  mapId: string | null;
  sheetId: string | null;
  sheet: SheetContent | null;
  /** Server revision the current content is based on. */
  revision: number;
  /** Bumped on every content change (commit, undo, redo); autosave watches it. */
  changeId: number;
  selection: string[];
  /** Selected relationship or boundary; topics and items are never selected together. */
  item: ItemRef | null;
  editingId: string | null;
  /** When editing started by typing a character, the text to start with. */
  editingSeed: string | null;
  past: HistoryEntry[];
  future: HistoryEntry[];

  load: (args: LoadArgs) => void;
  reset: () => void;
  commit: (
    label: string,
    recipe: (draft: Draft<SheetContent>) => void,
    /** Selection after the change; a function is called after the recipe has run. */
    selectionAfter?: string[] | (() => string[]),
    options?: CommitOptions,
  ) => boolean;
  undo: () => void;
  redo: () => void;
  select: (ids: string[], mode?: SelectMode) => void;
  selectItem: (item: ItemRef | null) => void;
  startEditing: (id: string, seed?: string | null) => void;
  stopEditing: () => void;
  setRevision: (revision: number) => void;
}

const empty = {
  mapId: null,
  sheetId: null,
  sheet: null,
  revision: 0,
  changeId: 0,
  selection: [],
  item: null,
  editingId: null,
  editingSeed: null,
  past: [],
  future: [],
};

/** Keep only ids that still exist (after undo/redo or deletes). */
function existing(sheet: SheetContent, ids: string[]): string[] {
  return ids.filter((id) => id in sheet.topics);
}

export const useDocStore = create<DocState>()((set, get) => ({
  ...empty,

  load: ({ mapId, sheetId, sheet, revision }) =>
    set({
      ...empty,
      mapId,
      sheetId,
      sheet,
      revision,
      selection: [sheet.rootTopicId],
    }),

  reset: () => set(empty),

  commit: (label, recipe, selectionAfter, options) => {
    const { sheet, selection, past, future } = get();
    if (!sheet) return false;
    const [next, patches, inverse] = produceWithPatches(sheet, recipe);
    const wanted = typeof selectionAfter === "function" ? selectionAfter() : selectionAfter;
    if (patches.length === 0) {
      if (wanted) set({ selection: existing(sheet, wanted) });
      return false;
    }
    const after = existing(next, wanted ?? selection);
    const now = Date.now();
    const last = past[past.length - 1];
    const merge =
      options?.coalesce !== undefined &&
      future.length === 0 &&
      last?.coalesce === options.coalesce &&
      (options.sticky === true || now - last.at < COALESCE_MS);
    const entry: HistoryEntry = merge
      ? {
          ...last,
          patches: [...last.patches, ...patches],
          inverse: [...inverse, ...last.inverse],
          selectionAfter: after,
          at: now,
        }
      : {
          label,
          patches,
          inverse,
          selectionBefore: selection,
          selectionAfter: after,
          coalesce: options?.coalesce,
          at: now,
        };
    set({
      sheet: next,
      selection: after,
      past: merge ? [...past.slice(0, -1), entry] : [...past, entry].slice(-HISTORY_LIMIT),
      future: [],
      changeId: get().changeId + 1,
    });
    return true;
  },

  undo: () => {
    const { sheet, past, future } = get();
    const entry = past[past.length - 1];
    if (!sheet || !entry) return;
    const next = applyPatches(sheet, entry.inverse);
    set({
      sheet: next,
      past: past.slice(0, -1),
      future: [...future, entry],
      selection: existing(next, entry.selectionBefore),
      editingId: null,
      changeId: get().changeId + 1,
    });
  },

  redo: () => {
    const { sheet, past, future } = get();
    const entry = future[future.length - 1];
    if (!sheet || !entry) return;
    const next = applyPatches(sheet, entry.patches);
    set({
      sheet: next,
      past: [...past, entry],
      future: future.slice(0, -1),
      selection: existing(next, entry.selectionAfter),
      editingId: null,
      changeId: get().changeId + 1,
    });
  },

  select: (ids, mode = "replace") => {
    const { selection } = get();
    if (mode === "replace") return set({ selection: ids, item: null });
    if (mode === "add") return set({ selection: [...new Set([...selection, ...ids])], item: null });
    const toggled = new Set(selection);
    for (const id of ids) {
      if (toggled.has(id)) toggled.delete(id);
      else toggled.add(id);
    }
    set({ selection: [...toggled], item: null });
  },

  selectItem: (item) => set({ item, selection: item ? [] : get().selection, editingId: null }),

  startEditing: (id, seed = null) => set({ editingId: id, editingSeed: seed, selection: [id] }),
  stopEditing: () => set({ editingId: null, editingSeed: null }),
  setRevision: (revision) => set({ revision }),
}));
