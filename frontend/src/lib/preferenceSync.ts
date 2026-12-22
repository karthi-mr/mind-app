/**
 * Keeps the light/dark choice and accent colour in step with the account, so they follow
 * the user to every browser. The browser's copy (localStorage) still applies before the first
 * paint; the account's copy wins once it loads, and later changes are saved to the account.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { meKey, updatePreferences } from "@/api/auth";
import { isAccent } from "@/lib/accents";
import { useUiStore } from "@/store/uiStore";
import type { Preferences, User } from "@/types/api";

type Synced = Pick<Preferences, "theme" | "accent">;

export function usePreferenceSync(user: User | null | undefined): void {
  const qc = useQueryClient();
  const userId = user?.id;
  const server = user?.preferences;

  useEffect(() => {
    if (!userId) return;
    const ui = useUiStore.getState();
    // What the account holds; null means "not chosen there yet".
    const last: Synced = { theme: server?.theme ?? null, accent: server?.accent ?? null };
    if (last.theme && last.theme !== ui.themePreference) ui.setThemePreference(last.theme);
    if (last.accent && isAccent(last.accent) && last.accent !== ui.accent) {
      ui.setAccent(last.accent);
    }

    const save = (next: Synced) => {
      const changes: Partial<Synced> = {};
      if (next.theme !== last.theme) changes.theme = next.theme;
      if (next.accent !== last.accent) changes.accent = next.accent;
      if (Object.keys(changes).length === 0) return;
      Object.assign(last, changes);
      updatePreferences(changes).then(
        (fresh) => {
          // Only an answer about this same account replaces the cached one.
          if (fresh && typeof fresh === "object" && fresh.id === userId) {
            qc.setQueryData(meKey, fresh);
          }
        },
        () => {
          /* offline or signed out: the browser keeps the choice, and it's sent next time */
        },
      );
    };
    // A choice someone made in this browser before the account had one is saved to the
    // account. Defaults are not: a fresh browser mustn't overwrite another browser's choice.
    const now = useUiStore.getState();
    const picked = (key: string) => {
      try {
        return localStorage.getItem(key) !== null;
      } catch {
        return false;
      }
    };
    save({
      theme: !last.theme && picked("mf-theme") ? now.themePreference : last.theme,
      accent: !last.accent && picked("mf-accent") ? now.accent : last.accent,
    });
    return useUiStore.subscribe((s, prev) => {
      // Only what was just changed is sent.
      save({
        theme: s.themePreference !== prev.themePreference ? s.themePreference : last.theme,
        accent: s.accent !== prev.accent ? s.accent : last.accent,
      });
    });
    // Re-run only when the account or its stored choices change.
  }, [userId, server?.theme, server?.accent, qc]);
}
