import type { Keymap } from "@/hooks/hotkeys";

export type EditorCommand =
  | "addChild"
  | "addSibling"
  | "insertBefore"
  | "insertParent"
  | "promote"
  | "delete"
  | "edit"
  | "toggleCollapse"
  | "navUp"
  | "navDown"
  | "navLeft"
  | "navRight"
  | "undo"
  | "redo"
  | "duplicate"
  | "selectAll"
  | "clearSelection"
  | "zoomIn"
  | "zoomOut"
  | "zoomReset"
  | "fitToScreen"
  | "centerRoot"
  | "toggleInspector"
  | "editNotes"
  | "editLink"
  | "nudgeUp"
  | "nudgeDown"
  | "nudgeLeft"
  | "nudgeRight"
  | "resetPosition"
  | "addRelationship"
  | "addBoundary"
  | "addSummary"
  | "addCallout"
  | "copyStyle"
  | "pasteStyle"
  | "resetStyle"
  | "drillDown"
  | "drillUp"
  | "copyTopicLink";

/** Default bindings. Copy/cut/paste use the native clipboard events (⌘/Ctrl + C, X, V). */
export const DEFAULT_KEYMAP: Keymap<EditorCommand> = {
  addChild: ["Tab", "Insert"],
  addSibling: ["Enter"],
  insertBefore: ["Shift+Enter"],
  insertParent: ["Mod+Enter"],
  promote: ["Shift+Tab"],
  delete: ["Delete", "Backspace"],
  edit: ["F2"],
  toggleCollapse: ["Space"],
  navUp: ["ArrowUp"],
  navDown: ["ArrowDown"],
  navLeft: ["ArrowLeft"],
  navRight: ["ArrowRight"],
  undo: ["Mod+Z"],
  redo: ["Mod+Shift+Z", "Mod+Y"],
  duplicate: ["Mod+D"],
  selectAll: ["Mod+A"],
  clearSelection: ["Escape"],
  zoomIn: ["Mod+="],
  zoomOut: ["Mod+-"],
  zoomReset: ["Mod+0"],
  fitToScreen: ["Mod+Shift+1"],
  centerRoot: ["Mod+Shift+2"],
  toggleInspector: ["Mod+I"],
  editNotes: ["Mod+Alt+N"],
  editLink: ["Mod+K"],
  nudgeUp: ["Alt+ArrowUp"],
  nudgeDown: ["Alt+ArrowDown"],
  nudgeLeft: ["Alt+ArrowLeft"],
  nudgeRight: ["Alt+ArrowRight"],
  resetPosition: ["Alt+0"],
  addRelationship: ["Mod+Shift+R"],
  addBoundary: ["Mod+Shift+B"],
  addSummary: ["Mod+Shift+]"],
  addCallout: ["Mod+Shift+L"],
  copyStyle: ["Mod+Alt+C"],
  pasteStyle: ["Mod+Alt+V"],
  resetStyle: ["Mod+Alt+R"],
  drillDown: ["F6", "Mod+Alt+D"],
  drillUp: ["Shift+F6", "Mod+Alt+U"],
  copyTopicLink: ["Mod+Alt+K"],
};

export const COMMAND_LABELS: Record<EditorCommand, string> = {
  addChild: "Add subtopic",
  addSibling: "Add topic after",
  insertBefore: "Add topic before",
  insertParent: "Insert parent topic",
  promote: "Move up a level",
  delete: "Delete topic",
  edit: "Edit text",
  toggleCollapse: "Collapse / expand",
  navUp: "Select topic above",
  navDown: "Select topic below",
  navLeft: "Select topic left",
  navRight: "Select topic right",
  undo: "Undo",
  redo: "Redo",
  duplicate: "Duplicate",
  selectAll: "Select all",
  clearSelection: "Clear selection",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  zoomReset: "Zoom to 100%",
  fitToScreen: "Fit to screen",
  centerRoot: "Centre on central topic",
  toggleInspector: "Show / hide the inspector",
  editNotes: "Edit notes",
  editLink: "Add or edit link",
  nudgeUp: "Nudge topic up",
  nudgeDown: "Nudge topic down",
  nudgeLeft: "Nudge topic left",
  nudgeRight: "Nudge topic right",
  resetPosition: "Reset nudged position",
  addRelationship: "Add relationship (then click the other topic)",
  addBoundary: "Add boundary around the selected topics",
  addSummary: "Add summary for the selected topics",
  addCallout: "Add callout",
  copyStyle: "Copy style",
  pasteStyle: "Paste style",
  resetStyle: "Reset style",
  drillDown: "Drill down: show only the selected branch",
  drillUp: "Drill up one level",
  copyTopicLink: "Copy link to topic",
};

/** Shortcuts that aren't keymap commands, for the help list. */
export const EXTRA_SHORTCUTS: [string, string][] = [
  ["Mod+C / Mod+X / Mod+V", "Copy / cut / paste (text lines become topics)"],
  ["Double-click", "Edit text"],
  ["Type any character", "Replace the topic's text"],
  ["Space + drag, middle-drag", "Pan"],
  ["Mod + wheel, pinch", "Zoom"],
  ["Shift/Mod + click, drag on canvas", "Multi-select"],
  ["Paste or drop a file", "Add an image or attachment to the topic"],
  ["Click an icon on a topic", "Open its notes, link, files, task or comments"],
  ["Alt + drag a topic", "Nudge it away from its automatic position"],
  ["Drag a topic onto empty canvas", "Detach it as a floating topic"],
];
