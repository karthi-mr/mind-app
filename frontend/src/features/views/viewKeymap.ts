/**
 * Page-level shortcuts for views and modes. They work wherever focus is in the editor
 * (canvas, outline, inspector), unlike the canvas-only editing keymap.
 */
import type { Keymap } from "@/hooks/hotkeys";

export type ViewCommand =
  | "find"
  | "zen"
  | "present"
  | "viewMap"
  | "viewOutline"
  | "viewGantt"
  | "viewBoard"
  | "viewBrainstorm"
  | "viewTable"
  | "study";

export const VIEW_KEYMAP: Keymap<ViewCommand> = {
  find: ["Mod+F"],
  // Not Mod+. : macOS browsers turn ⌘. into Escape.
  zen: ["Mod+Alt+Z"],
  present: ["F5", "Mod+Shift+P"],
  viewMap: ["Mod+Alt+1"],
  viewOutline: ["Mod+Alt+2"],
  viewGantt: ["Mod+Alt+3"],
  viewBrainstorm: ["Mod+Alt+4"],
  viewBoard: ["Mod+Alt+5"],
  viewTable: ["Mod+Alt+6"],
  study: ["Mod+Alt+S"],
};

export const VIEW_LABELS: Record<ViewCommand, string> = {
  find: "Find & replace",
  zen: "Zen mode",
  present: "Present (pitch mode)",
  viewMap: "Map view",
  viewOutline: "Outline view",
  viewGantt: "Gantt view",
  viewBoard: "Task board",
  viewBrainstorm: "Brainstorm board",
  viewTable: "Table view",
  study: "Study this branch (flashcards)",
};
