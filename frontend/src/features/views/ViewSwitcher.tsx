/** Map / Outline / Gantt / Brainstorm switcher in the editor's top bar. */
import { GanttChart, Lightbulb, List, Network } from "lucide-react";
import { type MainView, useViewStore } from "./viewStore";

const VIEWS: { id: MainView; label: string; icon: typeof List; keys: string }[] = [
  { id: "map", label: "Map", icon: Network, keys: "Mod+Alt+1" },
  { id: "outline", label: "Outline", icon: List, keys: "Mod+Alt+2" },
  { id: "gantt", label: "Gantt", icon: GanttChart, keys: "Mod+Alt+3" },
  { id: "brainstorm", label: "Brainstorm", icon: Lightbulb, keys: "Mod+Alt+4" },
];

export function ViewSwitcher() {
  const view = useViewStore((s) => s.view);
  const setView = useViewStore((s) => s.setView);
  return (
    <div
      className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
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
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            view === id
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}
