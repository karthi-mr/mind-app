import clsx from "clsx";
import { MarkerGlyph } from "@/icons/MarkerGlyph";
import { MARKER_GROUPS } from "@/icons/markerDefs";
import { toggleMarker } from "@/store/contentOps";
import type { SheetContent } from "@/types/sheet";
import { edit } from "../inspectorState";
import { Section } from "../shared";

export function MarkersSection({ sheet, ids }: { sheet: SheetContent; ids: string[] }) {
  const has = (id: string) => ids.every((t) => sheet.topics[t]?.markers.includes(id));
  return (
    <Section id="markers" title="Markers">
      <div className="space-y-2">
        {MARKER_GROUPS.map((g) => (
          <div key={g.id} role="group" aria-label={g.label}>
            <div className="mb-1 text-xs text-slate-500 dark:text-slate-400">{g.label}</div>
            <div className="flex flex-wrap gap-1">
              {g.markers.map((m) => {
                const on = has(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={m.label}
                    aria-pressed={on}
                    title={m.label}
                    onClick={() =>
                      edit(on ? "Remove marker" : "Add marker", (d) => toggleMarker(d, ids, m.id))
                    }
                    className={clsx(
                      "rounded-md p-1",
                      on
                        ? "bg-slate-200 ring-2 ring-slate-400 dark:bg-slate-700 dark:ring-slate-500"
                        : "hover:bg-slate-100 dark:hover:bg-slate-800",
                    )}
                  >
                    <MarkerGlyph id={m.id} size={20} />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
