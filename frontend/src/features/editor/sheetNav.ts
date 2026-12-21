/**
 * The open map's sheets, for code outside the editor page's React tree (sheet links, find
 * across sheets). EditorPage keeps it in step with useSheets.
 */
import { create } from "zustand";
import type { SheetSummary } from "@/types/sheet";

interface SheetNav {
  sheets: SheetSummary[];
  currentId: string | null;
  switchTo: (id: string, topicId?: string) => Promise<boolean>;
}

export const useSheetNav = create<SheetNav>()(() => ({
  sheets: [],
  currentId: null,
  switchTo: () => Promise.resolve(false),
}));
