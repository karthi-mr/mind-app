/**
 * Small hotkey manager. Combos are strings like "Mod+Shift+Z": "Mod" is ⌘ on macOS and Ctrl
 * elsewhere. Letters and digits match the physical key (event.code) so layouts and Alt
 * don't get in the way; other keys match event.key.
 */

export interface Combo {
  mod: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

export const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function parseCombo(combo: string): Combo {
  const parts = combo.split("+").map((p) => p.trim());
  const key = parts.pop() ?? "";
  const mods = new Set(parts.map((p) => p.toLowerCase()));
  return { mod: mods.has("mod"), shift: mods.has("shift"), alt: mods.has("alt"), key };
}

function keyMatches(key: string, e: KeyboardEvent): boolean {
  if (/^[a-z]$/i.test(key)) return e.code === `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return e.code === `Digit${key}` || e.code === `Numpad${key}`;
  if (key === "Space") return e.code === "Space" || e.key === " ";
  if (key === "=") return e.key === "=" || e.key === "+" || e.code === "Equal";
  if (key === "-") return e.key === "-" || e.key === "_" || e.code === "Minus";
  return e.key.toLowerCase() === key.toLowerCase();
}

export function matches(combo: Combo, e: KeyboardEvent, mac = isMac): boolean {
  const mod = mac ? e.metaKey : e.ctrlKey;
  // On macOS, Ctrl is never part of our combos; elsewhere Meta isn't.
  const stray = mac ? e.ctrlKey : e.metaKey;
  return (
    mod === combo.mod &&
    !stray &&
    e.shiftKey === combo.shift &&
    e.altKey === combo.alt &&
    keyMatches(combo.key, e)
  );
}

export type Keymap<C extends string> = Record<C, string[]>;

/** Find the command bound to this event, if any. */
export function resolveCommand<C extends string>(
  keymap: Keymap<C>,
  e: KeyboardEvent,
  mac = isMac,
): C | null {
  for (const [command, combos] of Object.entries(keymap) as [C, string[]][]) {
    if (combos.some((c) => matches(parseCombo(c), e, mac))) return command;
  }
  return null;
}

/** Human-readable combo, e.g. "⌘⇧Z" on macOS or "Ctrl+Shift+Z" elsewhere. */
export function formatCombo(combo: string, mac = isMac): string {
  const c = parseCombo(combo);
  const names: Record<string, string> = {
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Enter: mac ? "↩" : "Enter",
    Delete: mac ? "⌦" : "Del",
    Backspace: mac ? "⌫" : "Backspace",
    Escape: "Esc",
  };
  const key = names[c.key] ?? c.key;
  if (mac) return `${c.mod ? "⌘" : ""}${c.alt ? "⌥" : ""}${c.shift ? "⇧" : ""}${key}`;
  return [c.mod && "Ctrl", c.alt && "Alt", c.shift && "Shift", key].filter(Boolean).join("+");
}

/** True when keystrokes belong to a text field rather than the canvas. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}
