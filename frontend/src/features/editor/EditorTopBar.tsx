import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ArrowLeft,
  ChevronDown,
  CornerDownRight,
  ListTree,
  Shapes,
  PanelRight,
  Plus,
  Redo2,
  Undo2,
  Expand,
  GraduationCap,
  Presentation,
  Search,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useRenameMap } from "@/api/maps";
import { Logo } from "@/components/Logo";
import { NotificationBell } from "@/components/NotificationBell";
import { ThemeMenu } from "@/components/ThemeMenu";
import { PeerAvatars } from "@/features/live/PeerAvatars";
import { useDocStore } from "@/store/documentStore";
import type { MapRole } from "@/types/api";
import { useUiStore } from "@/store/uiStore";
import {
  addBoundary,
  addCallout,
  addChildTopic,
  addSiblingTopic,
  addSummary,
  collapseAll,
  expandAll,
  expandToLevel,
  startLinking,
} from "./commands";
import { AiMenu } from "@/features/ai/AiMenu";
import { FilterMenu } from "@/features/views/FilterMenu";
import { ViewSwitcher } from "@/features/views/ViewSwitcher";
import { FocusMenu } from "@/features/views/FocusTimer";
import { openFind, startPitch, startStudy, toggleZen } from "@/features/views/viewCommands";
import { useViewStore } from "@/features/views/viewStore";
import { SaveIndicator } from "./SaveIndicator";
import type { SaveStatus } from "./saveController";
import { ShortcutsDialog } from "./ShortcutsDialog";

interface Props {
  mapId: string;
  title: string;
  status: SaveStatus;
  error: string | null;
  /** The map menu (versions, templates), shown after the title. */
  fileMenu?: ReactNode;
  /** Your role on the map: only its owner renames it; viewers can't change anything. */
  role?: MapRole;
}

function MapTitle({
  mapId,
  title,
  canRename,
}: {
  mapId: string;
  title: string;
  canRename: boolean;
}) {
  const [value, setValue] = useState(title);
  const rename = useRenameMap(mapId);
  useEffect(() => setValue(title), [title]);
  const save = () => {
    const next = value.trim();
    if (next && next !== title) rename.mutate(next);
    else setValue(title);
  };
  if (!canRename) {
    return (
      <h1 className="min-w-0 max-w-xs truncate px-2 text-base font-bold" title={title}>
        {title}
      </h1>
    );
  }
  return (
    <input
      className="w-24 min-w-0 max-w-xs flex-shrink rounded-md max-xl:flex-1 sm:w-40 xl:w-auto bg-transparent rounded-xl px-2 py-1 text-base font-bold hover:bg-slate-100 focus:bg-white dark:hover:bg-slate-800 dark:focus:bg-slate-900"
      aria-label="Map title"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setValue(title);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export function EditorTopBar({ mapId, title, status, error, fileMenu, role = "owner" }: Props) {
  const canUndo = useDocStore((s) => s.past.length > 0);
  const canRedo = useDocStore((s) => s.future.length > 0);
  const { inspectorOpen, setInspectorOpen } = useUiStore();
  const findOpen = useViewStore((s) => s.find.open);
  const icon = "h-4 w-4";
  const item = "menu-item py-1.5 text-sm";

  return (
    <header className="relative z-20 flex min-h-14 shrink-0 items-center gap-1.5 border-b max-xl:flex-wrap max-xl:py-1.5 border-slate-200/80 bg-white/90 px-3 shadow-sm backdrop-blur before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-brand-gradient dark:border-white/10 dark:bg-slate-900/90">
      <Link
        to="/maps"
        className="group flex items-center gap-1.5 rounded-full py-1 pl-1.5 pr-2 transition hover:bg-slate-900/[0.06] dark:hover:bg-white/10"
        aria-label="Back to all maps"
        title="All maps"
      >
        <ArrowLeft className={`${icon} text-slate-500 transition group-hover:-translate-x-0.5`} />
        <Logo size={28} />
      </Link>
      <MapTitle mapId={mapId} title={title} canRename={role === "owner"} />
      {fileMenu}
      {role === "viewer" ? (
        <span className="ml-1 shrink-0 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">
          View only
        </span>
      ) : (
        <div className="ml-1 hidden shrink-0 whitespace-nowrap md:block">
          <SaveIndicator status={status} error={error} />
        </div>
      )}
      <div className="ml-2">
        <PeerAvatars />
      </div>
      {/* Below 1280px these make a second row, which scrolls sideways on a phone. */}
      <div className="contents max-xl:flex max-xl:w-full max-xl:gap-2 max-xl:justify-between max-xl:overflow-x-auto">
        <div className="flex-1 max-xl:hidden" />
        <ViewSwitcher />
        <div className="flex-1 max-xl:hidden" />
        <div
          className="flex shrink-0 items-center gap-0.5 rounded-full bg-slate-100/90 p-1 dark:bg-white/[0.06]"
          role="toolbar"
          aria-label="Editing"
        >
          <button
            className="btn-ghost px-2"
            onClick={() => useDocStore.getState().undo()}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo"
          >
            <Undo2 className={icon} />
          </button>
          <button
            className="btn-ghost px-2"
            onClick={() => useDocStore.getState().redo()}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo"
          >
            <Redo2 className={icon} />
          </button>
          <div className="mx-1 h-5 w-px bg-slate-300 dark:bg-white/15" />
          <button
            className="btn-ghost px-2"
            onClick={() => addSiblingTopic()}
            aria-label="Add topic"
            title="Add topic (Enter)"
          >
            <Plus className={icon} />
          </button>
          <button
            className="btn-ghost px-2"
            onClick={addChildTopic}
            aria-label="Add subtopic"
            title="Add subtopic (Tab)"
          >
            <CornerDownRight className={icon} />
          </button>
          <Menu.Root>
            <Menu.Trigger className="btn-ghost gap-0.5 px-2" aria-label="Insert" title="Insert">
              <Shapes className={icon} />
              <ChevronDown className="h-3 w-3 opacity-70" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content
                align="end"
                sideOffset={6}
                className="card z-50 min-w-56 p-1.5 shadow-lift"
              >
                {(
                  [
                    ["Relationship", startLinking, "Mod+Shift+R"],
                    ["Boundary", addBoundary, "Mod+Shift+B"],
                    ["Summary", addSummary, "Mod+Shift+]"],
                    ["Callout", addCallout, "Mod+Shift+L"],
                  ] as const
                ).map(([label, run, keys]) => (
                  <Menu.Item key={label} className={item} onSelect={() => run()}>
                    <span className="flex-1">{label}</span>
                    <kbd className="text-xs text-slate-400">{keys}</kbd>
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          <Menu.Root>
            <Menu.Trigger className="btn-ghost gap-0.5 px-2" aria-label="Expand and collapse">
              <ListTree className={icon} />
              <ChevronDown className="h-3 w-3 opacity-70" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content
                align="end"
                sideOffset={6}
                className="card z-50 min-w-44 p-1.5 shadow-lift"
              >
                <Menu.Item className={item} onSelect={expandAll}>
                  Expand all
                </Menu.Item>
                <Menu.Item className={item} onSelect={collapseAll}>
                  Collapse all
                </Menu.Item>
                <Menu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-800" />
                {[1, 2, 3, 4].map((n) => (
                  <Menu.Item key={n} className={item} onSelect={() => expandToLevel(n)}>
                    Expand to level {n}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          <div className="mx-1 h-5 w-px bg-slate-300 dark:bg-white/15" />
          <button
            className="btn-ghost px-2"
            onClick={openFind}
            aria-label="Find and replace"
            aria-pressed={findOpen}
            title="Find & replace (Mod+F)"
          >
            <Search className={icon} />
          </button>
          <FilterMenu />
          <AiMenu iconClassName={icon} />
          <FocusMenu iconClassName={icon} />
          <button
            className="btn-ghost px-2"
            onClick={toggleZen}
            aria-label="Zen mode"
            title="Zen mode (Mod+Alt+Z)"
          >
            <Expand className={icon} />
          </button>
          <button
            className="btn-ghost px-2"
            onClick={startStudy}
            aria-label="Study"
            title="Study this branch as flashcards (Mod+Alt+S)"
          >
            <GraduationCap className={icon} />
          </button>
          <button
            className="btn-primary px-2.5 py-1.5"
            onClick={startPitch}
            aria-label="Present"
            title="Present (F5)"
          >
            <Presentation className={icon} />
          </button>
          <div className="mx-1 h-5 w-px bg-slate-300 dark:bg-white/15" />
          <ShortcutsDialog />
          <NotificationBell iconClassName={icon} />
          <ThemeMenu className="btn-ghost px-2" iconClassName={icon} />
          <button
            className="btn-ghost px-2"
            onClick={() => setInspectorOpen(!inspectorOpen)}
            aria-label={inspectorOpen ? "Hide inspector" : "Show inspector"}
            aria-pressed={inspectorOpen}
            title="Inspector (Mod+I)"
          >
            <PanelRight className={icon} />
          </button>
        </div>
      </div>
    </header>
  );
}
