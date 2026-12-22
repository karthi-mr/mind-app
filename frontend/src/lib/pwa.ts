/** Installing MindForge as an app, and the service worker that lets it open offline. */
import { useSyncExternalStore } from "react";

/** The browser's install prompt (Chromium only); not in the DOM typings yet. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Call once at start-up: registers the service worker and listens for the install prompt. */
export function setUpPwa(): void {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // offer it from the account menu instead of the browser's bar
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Without it the app still works; it just won't open offline.
      });
    });
  }
}

/** True while the browser would let MindForge be installed. */
export function useCanInstall(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => deferred !== null,
    () => false,
  );
}

export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  notify();
  await event.prompt();
  return (await event.userChoice).outcome === "accepted";
}

/** Forget maps kept for offline use: on sign-out, and before someone else signs in. */
export async function clearOfflineData(): Promise<void> {
  try {
    navigator.serviceWorker?.controller?.postMessage("clear-data");
    if ("caches" in window) await caches.delete("mf-data");
  } catch {
    // nothing cached, or storage unavailable
  }
}
