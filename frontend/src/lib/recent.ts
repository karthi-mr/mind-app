/** Recently opened maps and the "open my last map on startup" preference (this browser). */

const RECENT_KEY = "mf-recent";
const STARTUP_KEY = "mf-open-last";
const STARTED_KEY = "mf-started";
const MAX = 12;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

export function recentMapIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(read(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function recordRecentMap(id: string): void {
  write(RECENT_KEY, JSON.stringify([id, ...recentMapIds().filter((v) => v !== id)].slice(0, MAX)));
  markStarted();
}

/** The app has been used this session: don't jump to the last map any more. */
function markStarted(): void {
  try {
    sessionStorage.setItem(STARTED_KEY, "1");
  } catch {
    /* storage unavailable */
  }
}

export function forgetRecentMap(id: string): void {
  write(RECENT_KEY, JSON.stringify(recentMapIds().filter((v) => v !== id)));
}

export function openLastOnStartup(): boolean {
  return read(STARTUP_KEY) === "1";
}

export function setOpenLastOnStartup(on: boolean): void {
  write(STARTUP_KEY, on ? "1" : null);
}

/**
 * The map to jump to when the app starts, once per browser session (so going back to the
 * dashboard later doesn't bounce straight into the map again).
 */
export function startupMapId(): string | null {
  try {
    if (sessionStorage.getItem(STARTED_KEY)) return null;
    sessionStorage.setItem(STARTED_KEY, "1");
  } catch {
    return null;
  }
  return openLastOnStartup() ? (recentMapIds()[0] ?? null) : null;
}
