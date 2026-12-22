/** The editor's commands, views and dialogs, offered in the command palette. */
import { useCallback } from "react";
import { runCommand } from "@/features/editor/commands";
import { COMMAND_LABELS, DEFAULT_KEYMAP, type EditorCommand } from "@/features/editor/keymap";
import { FOCUS_MINUTES, startFocus } from "@/features/views/focusSession";
import {
  openFind,
  showView,
  startPitch,
  startStudy,
  toggleZen,
} from "@/features/views/viewCommands";
import { VIEW_KEYMAP, VIEW_LABELS, type ViewCommand } from "@/features/views/viewKeymap";
import { type PaletteAction, usePaletteActions } from "./paletteStore";

// Moving the selection or nudging one step at a time isn't useful from a list.
const SKIP = new Set<EditorCommand>([
  "navUp",
  "navDown",
  "navLeft",
  "navRight",
  "nudgeUp",
  "nudgeDown",
  "nudgeLeft",
  "nudgeRight",
  "clearSelection",
]);

const VIEW_RUN: Record<ViewCommand, () => void> = {
  find: openFind,
  zen: toggleZen,
  present: startPitch,
  viewMap: () => showView("map"),
  viewOutline: () => showView("outline"),
  viewGantt: () => showView("gantt"),
  viewBoard: () => showView("board"),
  viewBrainstorm: () => showView("brainstorm"),
  viewTable: () => showView("table"),
  study: startStudy,
};

export function useEditorPaletteActions(dialogs: {
  history: () => void;
  exportMap: () => void;
  share: () => void;
}): void {
  const { history, exportMap, share } = dialogs;
  const provider = useCallback((): PaletteAction[] => {
    const edit = (Object.keys(COMMAND_LABELS) as EditorCommand[])
      .filter((c) => !SKIP.has(c))
      .map((c) => ({
        id: `edit-${c}`,
        group: "Edit",
        label: COMMAND_LABELS[c],
        keys: DEFAULT_KEYMAP[c]?.[0],
        run: () => runCommand(c),
      }));
    const views = (Object.keys(VIEW_LABELS) as ViewCommand[]).map((v) => ({
      id: `view-${v}`,
      group: "View",
      label: VIEW_LABELS[v],
      keys: VIEW_KEYMAP[v]?.[0],
      run: VIEW_RUN[v],
    }));
    const map: PaletteAction[] = [
      {
        id: "map-history",
        group: "Map",
        label: "Version history…",
        keywords: "restore",
        run: history,
      },
      {
        id: "map-export",
        group: "Map",
        label: "Export…",
        keywords: "png pdf svg markdown word",
        run: exportMap,
      },
      {
        id: "map-share",
        group: "Map",
        label: "Share…",
        keywords: "link invite collaborate",
        run: share,
      },
    ];
    const focus = FOCUS_MINUTES.map((m) => ({
      id: `focus-${m}`,
      group: "Focus",
      label: `Focus session: ${m} minutes`,
      keywords: "brainstorm timer zen",
      run: () => startFocus(m),
    }));
    return [...map, ...views, ...focus, ...edit];
  }, [history, exportMap, share]);
  usePaletteActions("editor", provider);
}
