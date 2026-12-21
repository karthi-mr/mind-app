/** What happens when you click the extras on a topic (indicator icons, markers, links). */
import { useCanvasStore } from "@/canvas/canvasStore";
import type { IndicatorKind } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";
import type { Hyperlink } from "@/types/sheet";

export type Navigate = (path: string) => void;

/** Select a topic, expanding collapsed ancestors so it is visible, and scroll to it. */
export function revealTopic(id: string): void {
  const doc = useDocStore.getState();
  const sheet = doc.sheet;
  if (!sheet?.topics[id]) return;
  const hidden: string[] = [];
  for (let p = sheet.topics[id]?.parentId; p; p = sheet.topics[p]?.parentId ?? null) {
    if (sheet.topics[p]?.collapsed) hidden.push(p);
  }
  if (hidden.length) {
    doc.commit("Expand", (d) => {
      for (const h of hidden) {
        const t = d.topics[h];
        if (t) t.collapsed = false;
      }
    });
  }
  doc.select([id]);
  // The layout updates on the next render; wait for it before scrolling.
  requestAnimationFrame(() => {
    const box = useCanvasStore.getState().layout?.boxes.get(id);
    if (box) useCanvasStore.getState().ensureVisible(box);
  });
}

export function followLink(link: Hyperlink, navigate: Navigate): void {
  switch (link.kind) {
    case "url":
      window.open(link.target, "_blank", "noopener,noreferrer");
      return;
    case "topic":
      revealTopic(link.target);
      return;
    case "map":
      navigate(`/maps/${link.target}`);
      return;
    case "sheet":
      // Multiple sheets arrive in Phase 7; until then a sheet link opens the inspector.
      useUiStore.getState().openInspector("topic", "link");
  }
}

export function activateIndicator(topicId: string, kind: IndicatorKind, navigate: Navigate): void {
  const doc = useDocStore.getState();
  doc.select([topicId]);
  const ui = useUiStore.getState();
  switch (kind) {
    case "notes":
      ui.openInspector("notes", "notes");
      return;
    case "link": {
      const link = doc.sheet?.topics[topicId]?.hyperlink;
      if (link) followLink(link, navigate);
      return;
    }
    case "attachment":
      ui.openInspector("topic", "attachments");
      return;
    case "comments":
      ui.openInspector("topic", "comments");
      return;
    case "task":
      ui.openInspector("topic", "task");
  }
}
