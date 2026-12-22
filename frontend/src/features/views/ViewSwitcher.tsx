/** Map / Outline / Gantt / Board / Brainstorm / Table switcher in the editor's top bar. */
import { GanttChart, KanbanSquare, Lightbulb, List, Network, Table2 } from "lucide-react";
import { type MainView, useViewStore } from "./viewStore";

const VIEWS: { id: MainView; label: string; icon: typeof List; keys: string }[] = [
  { id: "map", label: "Map", icon: Network, keys: "Mod+Alt+1" },
  { id: "outline", label: "Outline", icon: List, keys: "Mod+Alt+2" },
  { id: "gantt", label: "Gantt", icon: GanttChart, keys: "Mod+Alt+3" },
  { id: "brainstorm", label: "Brainstorm", icon: Lightbulb, keys: "Mod+Alt+4" },
  { id: "board", label: "Board", icon: KanbanSquare, keys: "Mod+Alt+5" },
  { id: "table", label: "Table", icon: Table2, keys: "Mod+Alt+6" },
];

export function ViewSwitcher() {
  const view = useViewStore((s) => s.view);
  const setView = useViewStore((s) => s.setView);
  return (
    <div
      className="flex shrink-0 items-center gap-0.5 rounded-full bg-slate-100/90 p-1 dark:bg-white/[0.06]"
      role="tablist"
      aria-label="View"
    >
      {VIEWS.map(({ id, label, icon: Icon, keys }) => (
        <button
          key={id}
          role="tab"
          aria-selected={view === id}
          aria-label={label}
          onClick={() => setView(id)}
          title={`${label} (${keys})`}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
            view === id
              ? "bg-brand-gradient text-white shadow-glow"
              : "text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}
