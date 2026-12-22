/**
 * The command palette's state and its action registry. Pages register the actions that
 * make sense while they're open (the editor adds its commands); the palette lists them.
 */
import { useEffect } from "react";
import { create } from "zustand";

export interface PaletteAction {
  id: string;
  label: string;
  group: string;
  /** Shortcut shown on the right, e.g. "Mod+Shift+R". */
  keys?: string;
  /** Extra words that should match, e.g. "dark" for a theme command. */
  keywords?: string;
  run: () => void;
}

type Provider = () => PaletteAction[];

interface PaletteState {
  open: boolean;
  captureOpen: boolean;
  captureText: string;
  providers: Record<string, Provider>;
  setOpen: (open: boolean) => void;
  openCapture: (text?: string) => void;
  closeCapture: () => void;
  register: (key: string, provider: Provider) => void;
  unregister: (key: string) => void;
}

export const usePaletteStore = create<PaletteState>()((set) => ({
  open: false,
  captureOpen: false,
  captureText: "",
  providers: {},
  setOpen: (open) => set({ open }),
  openCapture: (text = "") => set({ captureOpen: true, captureText: text, open: false }),
  closeCapture: () => set({ captureOpen: false, captureText: "" }),
  register: (key, provider) => set((s) => ({ providers: { ...s.providers, [key]: provider } })),
  unregister: (key) =>
    set((s) => {
      const { [key]: _gone, ...rest } = s.providers;
      return { providers: rest };
    }),
}));

/** Offer these actions in the palette while the calling component is mounted. */
export function usePaletteActions(key: string, provider: Provider): void {
  useEffect(() => {
    usePaletteStore.getState().register(key, provider);
    return () => usePaletteStore.getState().unregister(key);
  }, [key, provider]);
}

/**
 * Scores how well `query` matches `text`: every query character must appear in order.
 * Higher is better; matches at word starts and runs of consecutive characters score more.
 * Returns -1 when it doesn't match.
 */
export function matchScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = text.toLowerCase();
  const direct = t.indexOf(q);
  if (direct >= 0) return 1000 - direct + (direct === 0 || t[direct - 1] === " " ? 200 : 0);
  let score = 0;
  let ti = 0;
  let run = 0;
  for (const ch of q) {
    if (ch === " ") continue;
    const found = t.indexOf(ch, ti);
    if (found < 0) return -1;
    run = found === ti ? run + 1 : 0;
    score += 1 + run * 2 + (found === 0 || t[found - 1] === " " ? 5 : 0);
    ti = found + 1;
  }
  return score;
}
