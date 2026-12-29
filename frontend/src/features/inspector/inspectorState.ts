import type { Draft } from "immer";
import { useDocStore } from "@/store/documentStore";
import type { SheetContent, Topic } from "@/types/sheet";

export interface SelectionInfo {
  sheet: SheetContent | null;
  ids: string[];
  /** The topic when exactly one is selected. */
  topic: Topic | null;
}

export function useSelectionInfo(): SelectionInfo {
  const sheet = useDocStore((s) => s.sheet);
  const selection = useDocStore((s) => s.selection);
  const ids = sheet ? selection.filter((id) => id in sheet.topics) : [];
  const topic = sheet && ids.length === 1 ? (sheet.topics[ids[0] as string] ?? null) : null;
  return { sheet, ids, topic };
}

/** Commit an edit; a `coalesce` key merges rapid edits (typing, sliders) into one undo step. */
export function edit(
  label: string,
  recipe: (d: Draft<SheetContent>) => void,
  coalesce?: string,
): void {
  useDocStore.getState().commit(label, recipe, undefined, coalesce ? { coalesce } : undefined);
}

export const fieldClass =
  "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm placeholder:text-slate-400 focus:border-slate-400 focus:outline-hidden dark:focus:border-slate-500 dark:border-slate-700 dark:bg-slate-900";

export const labelClass = "mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300";
