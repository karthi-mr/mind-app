import clsx from "clsx";
import { PanelRightClose } from "lucide-react";
import { type KeyboardEvent, useRef } from "react";
import { useDocStore } from "@/store/documentStore";
import { useUiStore, type InspectorTab } from "@/store/uiStore";
import { ItemPanel } from "./ItemPanel";
import { NotesTab } from "./NotesTab";
import { StructureTab } from "./StructureTab";
import { StyleTab } from "./StyleTab";
import { ThemeTab } from "./ThemeTab";
import { TopicTab } from "./TopicTab";

const TABS: { id: InspectorTab; label: string }[] = [
  { id: "style", label: "Style" },
  { id: "theme", label: "Theme" },
  { id: "structure", label: "Structure" },
  { id: "topic", label: "Topic" },
  { id: "notes", label: "Notes" },
];

/** Side panel for the selected topic(s). Collapsible; its open state is remembered. */
export function Inspector() {
  const open = useUiStore((s) => s.inspectorOpen);
  const tab = useUiStore((s) => s.inspectorTab);
  const setTab = useUiStore((s) => s.setInspectorTab);
  const setOpen = useUiStore((s) => s.setInspectorOpen);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const item = useDocStore((s) => s.item);

  if (!open) return null;

  // Arrow keys move between tabs (WAI-ARIA tabs pattern).
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + TABS.length) % TABS.length;
    setTab(TABS[next]?.id ?? "topic");
    tabRefs.current[next]?.focus();
  };

  return (
    <aside
      aria-label="Inspector"
      className="flex w-80 shrink-0 flex-col border-l border-slate-200/80 bg-white dark:border-white/10 dark:bg-slate-900 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:h-[60dvh] max-md:w-full max-md:rounded-t-2xl max-md:border-l-0 max-md:border-t max-md:shadow-lift"
    >
      <div className="flex items-center gap-1 border-b border-slate-200/80 px-2 py-2 dark:border-white/10">
        <div
          role="tablist"
          aria-label="Inspector tabs"
          className="flex flex-1 gap-0.5 rounded-full bg-slate-100/90 p-1 dark:bg-white/[0.06]"
          onKeyDown={onTabKey}
        >
          {TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`mf-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="mf-inspector-panel"
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={clsx(
                "flex-1 whitespace-nowrap rounded-full px-1 py-1 text-xs font-semibold transition",
                tab === t.id
                  ? "bg-brand-gradient text-white shadow-glow"
                  : "text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn-ghost px-2"
          onClick={() => setOpen(false)}
          aria-label="Hide inspector"
          title="Hide inspector (Mod+I)"
        >
          <PanelRightClose className="h-4 w-4" />
        </button>
      </div>
      <div
        id="mf-inspector-panel"
        role="tabpanel"
        aria-labelledby={`mf-tab-${tab}`}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {item ? (
          <ItemPanel item={item} />
        ) : (
          <>
            {tab === "style" && <StyleTab />}
            {tab === "theme" && <ThemeTab />}
            {tab === "structure" && <StructureTab />}
            {tab === "topic" && <TopicTab />}
            {tab === "notes" && <NotesTab />}
          </>
        )}
      </div>
    </aside>
  );
}
