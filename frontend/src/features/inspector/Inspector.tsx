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
      className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center border-b border-slate-200 px-2 dark:border-slate-800">
        <div
          role="tablist"
          aria-label="Inspector tabs"
          className="flex flex-1"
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
                "-mb-px whitespace-nowrap border-b-2 px-1.5 py-2.5 text-[13px] font-medium",
                tab === t.id
                  ? "border-brand-500 text-slate-900 dark:text-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200",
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
