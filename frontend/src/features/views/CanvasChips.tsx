/** Status chips over the map: the drill-down breadcrumb and the active filter. */
import { ChevronRight, X } from "lucide-react";
import { useMemo } from "react";
import { useDocStore } from "@/store/documentStore";
import { filterMatches, pathTo } from "./search";
import { activeDrillRoot, exitDrill } from "./viewCommands";
import { filterActive, useViewStore } from "./viewStore";

export function CanvasChips() {
  const sheet = useDocStore((s) => s.sheet);
  const drillRoot = useViewStore((s) => s.drillRoot);
  const filter = useViewStore((s) => s.filter);
  const setFilter = useViewStore((s) => s.setFilter);
  const setDrillRoot = useViewStore((s) => s.setDrillRoot);
  // Re-read on sheet changes so a deleted drill root hides the breadcrumb.
  const drill = useMemo(() => (sheet && drillRoot ? activeDrillRoot() : null), [sheet, drillRoot]);
  const matched = useMemo(
    () =>
      sheet && filterActive(filter) ? filterMatches(sheet, filter.markers, filter.labels).size : 0,
    [sheet, filter],
  );
  if (!sheet || (!drill && !filterActive(filter))) return null;
  const chip =
    "card pointer-events-auto flex items-center gap-1 px-2 py-1 text-xs shadow-xs max-w-full";
  return (
    <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[60%] flex-col items-start gap-1.5">
      {drill && (
        <nav className={chip} aria-label="Drill-down path">
          {pathTo(sheet, drill).map((id, i, all) => {
            const last = i === all.length - 1;
            const title = sheet.topics[id]?.title || "Untitled";
            return (
              <span key={id} className="flex min-w-0 items-center gap-1">
                {i > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />}
                {last ? (
                  <span className="truncate font-medium" aria-current="page">
                    {title}
                  </span>
                ) : (
                  <button
                    className="truncate text-brand-600 hover:underline dark:text-brand-300"
                    onClick={() => setDrillRoot(i === 0 ? null : id)}
                  >
                    {title}
                  </button>
                )}
              </span>
            );
          })}
          <button
            className="ml-1 rounded-sm p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800"
            onClick={exitDrill}
            aria-label="Show the whole map"
            title="Show the whole map (Shift+F6 goes up one level)"
          >
            <X className="h-3 w-3" />
          </button>
        </nav>
      )}
      {filterActive(filter) && (
        <div className={chip} role="status">
          <span>
            Filter: {matched} {matched === 1 ? "topic matches" : "topics match"}
          </span>
          <button
            className="ml-1 rounded-sm p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800"
            onClick={() => setFilter({ markers: [], labels: [] })}
            aria-label="Clear filter"
            title="Clear filter"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
