/** Commands for views and modes: drill-down, find, zen, presentation and view switching. */
import { useCanvasStore } from "@/canvas/canvasStore";
import type { Box } from "@/layout";
import { useDocStore } from "@/store/documentStore";
import * as ops from "@/store/topicOps";
import { toast } from "@/components/toastStore";
import { pathTo } from "./search";
import { type MainView, useViewStore } from "./viewStore";

const doc = () => useDocStore.getState();
const views = () => useViewStore.getState();

/** The drill-down root if it still exists. */
export function activeDrillRoot(): string | null {
  const id = views().drillRoot;
  const sheet = doc().sheet;
  return id && sheet && id in sheet.topics && id !== sheet.rootTopicId ? id : null;
}

export function drillDown(id = doc().selection[doc().selection.length - 1]): void {
  const sheet = doc().sheet;
  if (!sheet || !id || !(id in sheet.topics)) return;
  if (id === sheet.rootTopicId) {
    views().setDrillRoot(null);
    return;
  }
  const topic = sheet.topics[id];
  if (topic?.collapsed) doc().commit("Expand", (d) => ops.setCollapsed(d, id, false));
  views().setView("map");
  views().setDrillRoot(id);
  doc().select([id]);
}

/** One level up, back to the whole map from a main topic. */
export function drillUp(): void {
  const sheet = doc().sheet;
  const current = activeDrillRoot();
  if (!sheet || !current) return;
  const parent = sheet.topics[current]?.parentId ?? null;
  views().setDrillRoot(parent && parent !== sheet.rootTopicId ? parent : null);
  doc().select([current]);
}

export function exitDrill(): void {
  views().setDrillRoot(null);
}

/** Run `fn` with the topic's box once a layout that contains it has been published. */
function whenLaidOut(id: string, fn: (box: Box) => void, waitForNew: boolean): void {
  const now = useCanvasStore.getState().layout;
  const box = waitForNew ? undefined : now?.boxes.get(id);
  if (box) {
    fn(box);
    return;
  }
  const unsubscribe = useCanvasStore.subscribe((state, prev) => {
    if (state.layout === prev.layout) return;
    const b = state.layout?.boxes.get(id);
    if (!b) return;
    unsubscribe();
    fn(b);
  });
  setTimeout(unsubscribe, 2000);
}

/**
 * Select a topic and bring it on screen: leave a drill-down that hides it, expand collapsed
 * ancestors (one undo step) and scroll the canvas to it.
 */
export function revealTopic(id: string): void {
  const sheet = doc().sheet;
  if (!sheet || !(id in sheet.topics)) return;
  let changed = false;
  const drill = activeDrillRoot();
  if (drill && !pathTo(sheet, id).includes(drill)) {
    views().setDrillRoot(null);
    changed = true;
  }
  const hidden = pathTo(sheet, id)
    .slice(0, -1)
    .filter((a) => sheet.topics[a]?.collapsed);
  if (hidden.length > 0) {
    doc().commit("Reveal topic", (d) => hidden.forEach((a) => ops.setCollapsed(d, a, false)));
    changed = true;
  }
  doc().select([id]);
  if (views().view === "map")
    whenLaidOut(id, (box) => useCanvasStore.getState().ensureVisible(box), changed);
}

export function openFind(): void {
  const v = views();
  if (v.view === "table") {
    document.getElementById("mf-table-filter")?.focus();
    return;
  }
  if (v.view !== "map" && v.view !== "outline") v.setView("map");
  v.setFind({ open: true });
  // The bar focuses its input when it opens; this refocuses it if it was already open.
  requestAnimationFrame(() => document.getElementById("mf-find-input")?.focus());
}

export function closeFind(): void {
  views().setFind({ open: false });
}

async function setFullscreen(on: boolean): Promise<void> {
  try {
    if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen();
    if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch {
    /* Full screen is a bonus: the mode works without it. */
  }
}

export function setZen(on: boolean): void {
  if (views().zen === on) return;
  views().setZen(on);
  void setFullscreen(on);
  if (on) toast(`Zen mode: press ${zenHint()} or Esc to leave`);
}

export const toggleZen = () => setZen(!views().zen);

export function startPitch(): void {
  const sheet = doc().sheet;
  if (!sheet) return;
  views().setFind({ open: false });
  views().setPitch(true);
  void setFullscreen(true);
}

export function stopPitch(): void {
  views().setPitch(false);
  if (!views().zen) void setFullscreen(false);
}

/** Flashcards for the selected topic's branch (the whole sheet when nothing is selected). */
export function startStudy(): void {
  const { sheet, selection } = doc();
  if (!sheet) return;
  const id = selection[selection.length - 1];
  views().setFind({ open: false });
  views().setStudy(id && id in sheet.topics ? id : sheet.rootTopicId);
}

export function showView(view: MainView): void {
  views().setView(view);
}

const isMacLike =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const zenHint = () => (isMacLike ? "⌘⌥Z" : "Ctrl+Alt+Z");
