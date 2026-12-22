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
import { openFind, startPitch, toggleZen } from "@/features/views/viewCommands";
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
      <h1 className="min-w-0 max-w-xs truncate px-2 text-sm font-semibold" title={title}>
        {title}
      </h1>
    );
  }
  return (
    <input
      className="w-24 min-w-0 max-w-xs flex-shrink rounded-md sm:w-40 xl:w-auto bg-transparent px-2 py-1 text-sm font-semibold hover:bg-slate-100 focus:bg-white dark:hover:bg-slate-800 dark:focus:bg-slate-900"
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
  const item =
    "flex cursor-pointer items-center rounded-md px-3 py-1.5 text-sm outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800";

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-2 dark:border-slate-800 dark:bg-slate-900">
      <Link to="/maps" className="btn-ghost px-2" aria-label="Back to all maps" title="All maps">
        <ArrowLeft className={icon} />
      </Link>
      <Logo size={22} />
      <MapTitle mapId={mapId} title={title} canRename={role === "owner"} />
      {fileMenu}
      {role === "viewer" ? (
        <span className="ml-1 shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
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
      <div className="flex-1" />
      <ViewSwitcher />
      <div className="flex-1" />
      <div className="flex items-center gap-0.5" role="toolbar" aria-label="Editing">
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
        <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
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
            <Menu.Content align="end" sideOffset={6} className="card z-50 min-w-56 p-1 shadow-lg">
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
            <Menu.Content align="end" sideOffset={6} className="card z-50 min-w-44 p-1 shadow-lg">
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
        <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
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
          onClick={startPitch}
          aria-label="Present"
          title="Present (F5)"
        >
          <Presentation className={icon} />
        </button>
        <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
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
    </header>
  );
}
