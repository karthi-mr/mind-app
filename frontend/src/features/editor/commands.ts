/**
 * Editor commands shared by hotkeys, toolbar buttons and menus. They read the stores
 * directly so they can be called from anywhere.
 */
import { useCanvasStore } from "@/canvas/canvasStore";
import {
  type ClipNode,
  duplicateTopics,
  extractSelection,
  insertClip,
  parseTextOutline,
  toTextOutline,
} from "@/store/clipboard";
import { useUiStore } from "@/store/uiStore";
import { useDocStore } from "@/store/documentStore";
import { findNeighbor, type NavDirection } from "@/store/navigation";
import * as extras from "@/store/extrasOps";
import * as ops from "@/store/topicOps";
import { toast } from "@/components/toastStore";
import type { Point, SheetContent, TopicStyle } from "@/types/sheet";
import { activeDrillRoot, drillDown, drillUp } from "@/features/views/viewCommands";
import type { EditorCommand } from "./keymap";
import { copyText, topicLink } from "./topicLink";

const doc = () => useDocStore.getState();
const canvas = () => useCanvasStore.getState();

/** The topic most commands act on: the most recently selected one. */
export function focusTopic(): string | null {
  const { selection, sheet } = doc();
  const id = selection[selection.length - 1];
  return id && sheet && id in sheet.topics ? id : null;
}

/** Create a topic with a fresh id, select it and start editing its text. */
function addAndEdit(label: string, recipe: (id: string) => (d: SheetContent) => void): void {
  const id = ops.newTopicId();
  if (doc().commit(label, recipe(id), [id])) doc().startEditing(id);
}

export function addChildTopic(): void {
  const parent = focusTopic();
  if (!parent) return;
  addAndEdit(
    "Add subtopic",
    (id) => (d) => ops.addChild(d, parent, id, ops.defaultTitle(d, parent)),
  );
}

export function addSiblingTopic(where: "before" | "after" = "after"): void {
  const ref = focusTopic();
  if (!ref) return;
  // Drilled into a branch, its topic acts as the centre: Enter adds a subtopic in view.
  if (ref === activeDrillRoot()) return addChildTopic();
  addAndEdit("Add topic", (id) => (d) => ops.addSibling(d, ref, id, where));
}

export function insertParentTopic(): void {
  const ref = focusTopic();
  if (!ref) return;
  addAndEdit("Insert parent", (id) => (d) => {
    ops.insertParent(d, ref, id, "Topic");
  });
}

export function promoteSelection(): void {
  const { sheet, selection } = doc();
  if (!sheet) return;
  const ids = ops.topLevelOnly(
    sheet,
    selection.filter((id) => !ops.isRoot(sheet, id)),
  );
  // Promote bottom-up so the promoted topics keep their relative order.
  doc().commit("Move up a level", (d) => [...ids].reverse().forEach((id) => ops.promote(d, id)));
}

export function deleteSelection(): void {
  const { selection, item } = doc();
  if (item) {
    doc().commit("Delete", (d) => extras.removeItem(d, item.kind, item.id));
    doc().selectItem(null);
    return;
  }
  let next: string | null = null;
  doc().commit(
    "Delete",
    (d) => {
      next = ops.removeTopics(d, selection);
    },
    () => (next ? [next] : []),
  );
}

export function toggleCollapseSelection(): void {
  const { sheet, selection } = doc();
  if (!sheet) return;
  const withKids = selection.filter((id) => (sheet.topics[id]?.children.length ?? 0) > 0);
  if (!withKids.length) return;
  const collapse = withKids.some((id) => !sheet.topics[id]?.collapsed);
  doc().commit(collapse ? "Collapse" : "Expand", (d) =>
    withKids.forEach((id) => ops.setCollapsed(d, id, collapse)),
  );
}

export function setCollapsed(id: string, collapsed: boolean): void {
  doc().commit(collapsed ? "Collapse" : "Expand", (d) => ops.setCollapsed(d, id, collapsed));
}

export function expandAll(): void {
  doc().commit("Expand all", (d) => ops.setAllCollapsed(d, false));
}

export function collapseAll(): void {
  doc().commit(
    "Collapse all",
    (d) => ops.setAllCollapsed(d, true),
    () => [doc().sheet?.rootTopicId ?? ""],
  );
}

export function expandToLevel(level: number): void {
  doc().commit(`Expand to level ${level}`, (d) => ops.expandToLevel(d, level));
}

export function commitTitle(id: string, title: string): void {
  const topic = doc().sheet?.topics[id];
  if (topic && topic.title !== title) doc().commit("Edit text", (d) => ops.setTitle(d, id, title));
}

export function navigate(dir: NavDirection): void {
  const from = focusTopic();
  const layout = canvas().layout;
  if (!layout) return;
  if (!from) {
    const root = doc().sheet?.rootTopicId;
    if (root) doc().select([root]);
    return;
  }
  const next = findNeighbor(layout.boxes, from, dir);
  if (!next) return;
  doc().select([next]);
  const box = layout.boxes.get(next);
  if (box) canvas().ensureVisible(box);
}

export function moveTopics(ids: string[], parentId: string, index?: number): void {
  doc().commit(
    "Move",
    (d) => {
      const parent = d.topics[parentId];
      if (!parent) return;
      let at = index ?? parent.children.length;
      for (const id of ops.topLevelOnly(d, ids)) {
        const t = d.topics[id];
        if (!t) continue;
        const before = t.parentId === parentId && parent.children.indexOf(id) < at;
        if (ops.moveTopic(d, id, parentId, at) && !before) at += 1;
      }
    },
    ids,
  );
}

// ---- relationships, boundaries, summaries, callouts --------------------------------------

/** Start drawing a relationship from the focused topic; the next topic clicked ends it. */
export function startLinking(): void {
  const id = focusTopic();
  if (id) canvas().setLinking({ from: id, point: null });
}

export function finishLinking(to: string): void {
  const linking = canvas().linking;
  canvas().setLinking(null);
  if (!linking) return;
  let created: string | null = null;
  doc().commit("Add relationship", (d) => {
    created = extras.addRelationship(d, linking.from, to);
  });
  if (created) doc().selectItem({ kind: "relationship", id: created });
}

export function addBoundary(): void {
  const { selection, sheet } = doc();
  if (!sheet || !extras.siblingRange(sheet, selection)) {
    notifyNeedsSiblings("a boundary");
    return;
  }
  let id: string | null = null;
  doc().commit("Add boundary", (d) => {
    id = extras.addBoundary(d, selection);
  });
  if (id) doc().selectItem({ kind: "boundary", id });
}

export function addSummary(): void {
  const { selection, sheet } = doc();
  if (!sheet || !extras.siblingRange(sheet, selection)) {
    notifyNeedsSiblings("a summary");
    return;
  }
  let id: string | null = null;
  doc().commit(
    "Add summary",
    (d) => {
      id = extras.addSummary(d, selection);
    },
    () => (id ? [id] : selection),
  );
  if (id) doc().startEditing(id);
}

export function addCallout(): void {
  const host = focusTopic();
  if (!host) return;
  let id: string | null = null;
  doc().commit(
    "Add callout",
    (d) => {
      id = extras.addCallout(d, host);
    },
    () => (id ? [id] : [host]),
  );
  if (id) doc().startEditing(id);
}

function notifyNeedsSiblings(what: string): void {
  toast(`Select one topic, or several topics with the same parent, to add ${what}.`);
}

// ---- format painter ----------------------------------------------------------------------

export function copyStyle(): void {
  const id = focusTopic();
  const style = id ? doc().sheet?.topics[id]?.style : undefined;
  if (!style) return;
  useUiStore.getState().setCopiedStyle(structuredClone(style));
  toast("Style copied");
}

export function pasteStyle(ids = doc().selection): void {
  const style = useUiStore.getState().copiedStyle;
  if (style) pasteStyleOnto(ids, style);
}

/** Give topics a copy of `style` (each keeps its own manual wrap width). */
export function pasteStyleOnto(ids: string[], style: TopicStyle): void {
  if (ids.length === 0) return;
  doc().commit("Paste style", (d) => {
    for (const id of ids) {
      const t = d.topics[id];
      if (t)
        t.style = { ...structuredClone(style), ...(t.style.width ? { width: t.style.width } : {}) };
    }
  });
}

export function resetStyle(): void {
  const { selection } = doc();
  if (!selection.length) return;
  doc().commit("Reset style", (d) => {
    for (const id of selection) {
      const t = d.topics[id];
      if (t) t.style = {};
    }
  });
}

export const NUDGE_STEP = 10;

/** Move the selection by (dx, dy): floating topics move, attached topics get an offset. */
export function nudgeSelection(dx: number, dy: number): void {
  const { selection } = doc();
  if (!selection.length) return;
  doc().commit(
    "Nudge",
    (d) => {
      for (const id of ops.topLevelOnly(d, selection)) {
        const t = d.topics[id];
        if (!t) continue;
        if (ops.isFloatingTopic(d, id) && t.position) {
          ops.setPosition(d, id, { x: t.position.x + dx, y: t.position.y + dy });
        } else {
          ops.setOffset(d, id, { x: (t.offset?.x ?? 0) + dx, y: (t.offset?.y ?? 0) + dy });
        }
      }
    },
    selection,
    { coalesce: `nudge:${selection.join(",")}` },
  );
}

export function resetSelectionPosition(): void {
  const { selection } = doc();
  doc().commit("Reset position", (d) => {
    for (const id of selection) ops.setOffset(d, id, null);
  });
}

/**
 * Finish a topic drag: onto a topic it reparents/reorders; onto empty canvas floating topics
 * move by the drag distance and attached ones are detached as floating topics.
 */
export function dropTopics(
  ids: string[],
  target: { parentId: string; index?: number } | null,
  from: Point,
  to: Point,
): void {
  if (target) return moveTopics(ids, target.parentId, target.index);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  doc().commit(
    "Move",
    (d) => {
      let stack = 0;
      for (const id of ops.topLevelOnly(d, ids)) {
        const t = d.topics[id];
        if (!t || ops.isRoot(d, id)) continue;
        if (ops.isFloatingTopic(d, id)) {
          const p = t.position ?? { x: 0, y: 0 };
          ops.setPosition(d, id, { x: p.x + dx, y: p.y + dy });
        } else if (ops.detachTopic(d, id, { x: to.x, y: to.y + stack })) {
          stack += 60;
        }
      }
    },
    ids,
  );
}

export function duplicateSelection(): void {
  let copies: string[] = [];
  doc().commit(
    "Duplicate",
    (d) => {
      copies = duplicateTopics(d, doc().selection);
    },
    () => copies,
  );
}

export function selectAll(): void {
  const layout = canvas().layout;
  if (layout) doc().select([...layout.boxes.keys()]);
}

// ---- clipboard ---------------------------------------------------------------------------

/** What we last copied, so pasting our own text restores full topics (notes, style, …). */
let internalClip: { text: string; nodes: ClipNode[] } | null = null;

export function copySelection(): string | null {
  const { sheet, selection } = doc();
  if (!sheet || selection.length === 0) return null;
  const text = toTextOutline(sheet, selection);
  internalClip = { text, nodes: extractSelection(sheet, selection) };
  return text;
}

export function cutSelection(): string | null {
  const { sheet, selection } = doc();
  if (!sheet) return null;
  const deletable = selection.filter((id) => !ops.isRoot(sheet, id));
  if (deletable.length === 0) return null;
  doc().select(deletable);
  const text = copySelection();
  deleteSelection();
  return text;
}

export function pasteText(text: string): void {
  const target = focusTopic() ?? doc().sheet?.rootTopicId;
  if (!target) return;
  const nodes =
    internalClip && internalClip.text === text ? internalClip.nodes : parseTextOutline(text);
  if (nodes.length === 0) return;
  let pasted: string[] = [];
  doc().commit(
    "Paste",
    (d) => {
      pasted = nodes.map((n) => insertClip(d, target, n));
    },
    () => pasted,
  );
}

// ---- dispatcher --------------------------------------------------------------------------

export function runCommand(command: EditorCommand): void {
  switch (command) {
    case "addChild":
      return addChildTopic();
    case "addSibling":
      return addSiblingTopic("after");
    case "insertBefore":
      return addSiblingTopic("before");
    case "insertParent":
      return insertParentTopic();
    case "promote":
      return promoteSelection();
    case "delete":
      return deleteSelection();
    case "edit": {
      const id = focusTopic();
      if (id) doc().startEditing(id);
      return;
    }
    case "toggleCollapse":
      return toggleCollapseSelection();
    case "navUp":
      return navigate("up");
    case "navDown":
      return navigate("down");
    case "navLeft":
      return navigate("left");
    case "navRight":
      return navigate("right");
    case "undo":
      return doc().undo();
    case "redo":
      return doc().redo();
    case "duplicate":
      return duplicateSelection();
    case "selectAll":
      return selectAll();
    case "clearSelection":
      canvas().setLinking(null);
      useUiStore.getState().setPainter(null);
      return doc().select([]);
    case "addRelationship":
      return startLinking();
    case "addBoundary":
      return addBoundary();
    case "addSummary":
      return addSummary();
    case "addCallout":
      return addCallout();
    case "copyStyle":
      return copyStyle();
    case "pasteStyle":
      return pasteStyle();
    case "resetStyle":
      return resetStyle();
    case "zoomIn":
      return canvas().zoomAt(1.2);
    case "zoomOut":
      return canvas().zoomAt(1 / 1.2);
    case "zoomReset":
      return canvas().zoomTo(1);
    case "fitToScreen":
      return canvas().fitToScreen();
    case "centerRoot":
      return canvas().centerRoot();
    case "toggleInspector": {
      const ui = useUiStore.getState();
      return ui.setInspectorOpen(!ui.inspectorOpen);
    }
    case "nudgeUp":
      return nudgeSelection(0, -NUDGE_STEP);
    case "nudgeDown":
      return nudgeSelection(0, NUDGE_STEP);
    case "nudgeLeft":
      return nudgeSelection(-NUDGE_STEP, 0);
    case "nudgeRight":
      return nudgeSelection(NUDGE_STEP, 0);
    case "resetPosition":
      return resetSelectionPosition();
    case "drillDown":
      return drillDown();
    case "drillUp":
      return drillUp();
    case "copyTopicLink": {
      const id = focusTopic();
      const { mapId, sheetId, sheet } = doc();
      if (!id || !mapId || !sheetId) return;
      void copyText(topicLink(mapId, sheetId, id)).then((ok) =>
        toast(
          ok ? `Link to “${sheet?.topics[id]?.title || "topic"}” copied` : "Couldn't copy the link",
          ok ? "success" : "error",
        ),
      );
      return;
    }
    case "editNotes":
    case "editLink": {
      const id = focusTopic();
      if (!id) return;
      doc().select([id]);
      if (command === "editNotes") useUiStore.getState().openInspector("notes", "notes");
      else useUiStore.getState().openInspector("topic", "link");
      return;
    }
  }
}
