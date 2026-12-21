import { useMemo } from "react";
import { sanitizeNoteHtml } from "@/lib/sanitize";
import type { NoteContent } from "@/types/sheet";

export interface NoteHover {
  topicId: string;
  /** Position inside the canvas container, in pixels. */
  x: number;
  y: number;
}

export function NotePreview({ hover, notes }: { hover: NoteHover; notes: NoteContent | null }) {
  const html = useMemo(() => sanitizeNoteHtml(notes?.html ?? ""), [notes]);
  if (!notes) return null;
  return (
    <div
      role="tooltip"
      className="mf-note-preview mf-rich pointer-events-none absolute z-20 max-h-72 w-80 overflow-hidden rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      style={{ left: hover.x, top: hover.y }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
