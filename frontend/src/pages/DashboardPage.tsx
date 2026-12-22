import clsx from "clsx";
import { Folder, LayoutGrid, List, Network, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useFolders, useMaps, useTopicSearch } from "@/api/maps";
import { EmptyTrashButton } from "@/features/dashboard/EmptyTrashButton";
import { FolderList } from "@/features/dashboard/FolderList";
import { LabelList, LabelResults } from "@/features/dashboard/Labels";
import { MentionResults } from "@/features/dashboard/Mentions";
import { MyTasks } from "@/features/dashboard/MyTasks";
import { folderPath } from "@/features/dashboard/folders";
import { MapCard, MapRow } from "@/features/dashboard/MapItems";
import { ImportButton } from "@/features/dashboard/ImportButton";
import { NewMapDialog } from "@/features/dashboard/NewMapDialog";
import { useDebounced } from "@/hooks/useDebounced";
import { openLastOnStartup, recentMapIds, setOpenLastOnStartup, startupMapId } from "@/lib/recent";
import { useUiStore } from "@/store/uiStore";
import type { MapSort, MapSummary, MapView } from "@/types/api";

type DashView = MapView | "recent";

const VIEWS: { id: DashView; label: string }[] = [
  { id: "active", label: "All maps" },
  { id: "recent", label: "Recent" },
  { id: "shared", label: "Shared with me" },
  { id: "starred", label: "Starred" },
  { id: "archived", label: "Archived" },
  { id: "trash", label: "Trash" },
];

const SORTS: { id: MapSort; label: string }[] = [
  { id: "updated_desc", label: "Last edited" },
  { id: "created_desc", label: "Newest" },
  { id: "title_asc", label: "Title A–Z" },
  { id: "title_desc", label: "Title Z–A" },
];

const navClass = (active: boolean) =>
  clsx(
    "w-full rounded-lg px-3 py-2 text-left text-sm",
    active
      ? "bg-slate-100 font-medium text-slate-900 dark:bg-slate-800 dark:text-white"
      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
  );

function isView(v: string | null): v is DashView {
  return VIEWS.some((x) => x.id === v);
}

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const folderId = params.get("folder");
  const label = params.get("label");
  const mentions = params.get("mentions") === "1";
  const myTasks = params.get("tasks") === "1";
  const rawView = params.get("view");
  const view: DashView =
    folderId || label || mentions || myTasks ? "active" : isView(rawView) ? rawView : "active";
  const [sort, setSort] = useState<MapSort>("updated_desc");
  const [query, setQuery] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [openLast, setOpenLast] = useState(openLastOnStartup);
  const q = useDebounced(query, 250);
  const { dashboardLayout, setDashboardLayout } = useUiStore();
  const navigate = useNavigate();
  const folders = useFolders();
  const maps = useMaps({
    view: view === "recent" ? "active" : view,
    sort,
    q,
    folderId,
  });
  const searching = q.trim().length > 0;
  const hits = useTopicSearch(view === "trash" ? "" : q);

  // "Open my last map on startup": once per browser session.
  useEffect(() => {
    const id = startupMapId();
    if (id) navigate(`/maps/${id}`, { replace: true });
  }, [navigate]);

  const shown = useMemo((): MapSummary[] | undefined => {
    if (!maps.data || view !== "recent") return maps.data;
    const byId = new Map(maps.data.map((m) => [m.id, m]));
    return recentMapIds().flatMap((id) => byId.get(id) ?? []);
  }, [maps.data, view]);

  const select = (next: { view?: DashView; folder?: string | null }) => {
    const p = new URLSearchParams();
    if (next.folder) p.set("folder", next.folder);
    else if (next.view && next.view !== "active") p.set("view", next.view);
    setParams(p);
  };

  const heading = folderId
    ? folderPath(folders.data ?? [], folderId) || "Folder"
    : VIEWS.find((v) => v.id === view)?.label;

  return (
    <div className="mx-auto flex max-w-6xl gap-8 px-4 py-8">
      <nav aria-label="Map views" className="hidden w-52 shrink-0 md:block">
        <button className="btn-primary mb-4 w-full" onClick={() => setNewOpen(true)}>
          <Plus className="h-4 w-4" /> New map
        </button>
        <ImportButton folderId={folderId} className="btn-ghost -mt-2 mb-4 w-full justify-center" />
        <ul className="space-y-1">
          {VIEWS.map((v) => {
            const active = !folderId && !label && !mentions && !myTasks && view === v.id;
            return (
              <li key={v.id}>
                <button
                  className={navClass(active)}
                  aria-current={active ? "page" : undefined}
                  onClick={() => select({ view: v.id })}
                >
                  {v.label}
                </button>
              </li>
            );
          })}
          <li>
            <button
              className={navClass(myTasks)}
              aria-current={myTasks ? "page" : undefined}
              onClick={() => setParams({ tasks: "1" })}
            >
              My tasks
            </button>
          </li>
          <li>
            <button
              className={navClass(mentions)}
              aria-current={mentions ? "page" : undefined}
              onClick={() => setParams({ mentions: "1" })}
            >
              Mentions
            </button>
          </li>
        </ul>
        <FolderList
          selected={folderId}
          onSelect={(id) => select(id ? { folder: id } : { view: "active" })}
        />
        <LabelList selected={label} onSelect={(l) => setParams({ label: l })} />
        <label className="mt-8 flex items-start gap-2 px-3 text-xs text-slate-500">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={openLast}
            onChange={(e) => {
              setOpenLastOnStartup(e.target.checked);
              setOpenLast(e.target.checked);
            }}
          />
          Open my last map when MindForge starts
        </label>
      </nav>

      {myTasks ? (
        <MyTasks />
      ) : mentions ? (
        <MentionResults />
      ) : label ? (
        <LabelResults label={label} />
      ) : (
        <section className="min-w-0 flex-1">
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <h1 className="mr-auto flex min-w-0 items-center gap-2 text-2xl font-semibold">
              {folderId && <Folder className="h-6 w-6 shrink-0 text-slate-400" aria-hidden />}
              <span className="truncate">{heading}</span>
            </h1>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="input w-56 pl-9"
                placeholder="Search maps and topics"
                aria-label="Search maps"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              className="input w-auto"
              aria-label="Sort maps"
              value={sort}
              onChange={(e) => setSort(e.target.value as MapSort)}
              disabled={view === "recent"}
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <div
              className="flex rounded-lg border border-slate-300 dark:border-slate-700"
              role="group"
              aria-label="Layout"
            >
              <button
                className={clsx(
                  "btn-ghost rounded-r-none",
                  dashboardLayout === "grid" && "bg-slate-100 dark:bg-slate-800",
                )}
                aria-pressed={dashboardLayout === "grid"}
                aria-label="Grid view"
                onClick={() => setDashboardLayout("grid")}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                className={clsx(
                  "btn-ghost rounded-l-none",
                  dashboardLayout === "list" && "bg-slate-100 dark:bg-slate-800",
                )}
                aria-pressed={dashboardLayout === "list"}
                aria-label="List view"
                onClick={() => setDashboardLayout("list")}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
            <ImportButton folderId={folderId} className="btn-ghost md:hidden" compact />
            <button
              className="btn-primary md:hidden"
              onClick={() => setNewOpen(true)}
              aria-label="New map"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {view === "trash" && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-500">
                Maps in the trash are deleted for good after 30 days.
              </p>
              <EmptyTrashButton
                count={searching ? null : (shown?.length ?? null)}
                disabled={!searching && (shown?.length ?? 0) === 0}
              />
            </div>
          )}
          {maps.isLoading && <p className="text-sm text-slate-500">Loading maps…</p>}
          {maps.isError && (
            <p role="alert" className="text-sm text-red-600">
              Could not load maps: {maps.error.message}
            </p>
          )}
          {shown && shown.length === 0 && (
            <EmptyState
              view={view}
              inFolder={folderId !== null}
              searching={searching}
              onCreate={() => setNewOpen(true)}
            />
          )}
          {shown && shown.length > 0 && (
            <ul
              className={clsx(
                dashboardLayout === "grid"
                  ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                  : "card divide-y divide-slate-200 dark:divide-slate-800",
              )}
            >
              {shown.map((m) =>
                dashboardLayout === "grid" ? (
                  <MapCard key={m.id} map={m} />
                ) : (
                  <MapRow key={m.id} map={m} />
                ),
              )}
            </ul>
          )}

          {searching && hits.data && hits.data.length > 0 && (
            <section className="mt-8" aria-label="Matching topics">
              <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
                Matching topics
              </h2>
              <ul className="card divide-y divide-slate-200 dark:divide-slate-800">
                {hits.data.map((h) => (
                  <li key={`${h.sheet_id}:${h.topic_id}`}>
                    <Link
                      to={`/maps/${h.map_id}?sheet=${h.sheet_id}&topic=${encodeURIComponent(h.topic_id)}`}
                      className="block px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <div className="truncate text-sm">{h.text}</div>
                      <div className="truncate text-xs text-slate-500">
                        {h.map_title} · {h.sheet_title}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
      )}
      <NewMapDialog open={newOpen} onOpenChange={setNewOpen} folderId={folderId} />
    </div>
  );
}

function EmptyState({
  view,
  inFolder,
  searching,
  onCreate,
}: {
  view: DashView;
  inFolder: boolean;
  searching: boolean;
  onCreate: () => void;
}) {
  const message = searching
    ? "No maps match your search."
    : inFolder
      ? "This folder is empty."
      : view === "active"
        ? "You don't have any maps yet."
        : view === "recent"
          ? "Maps you open will show up here."
          : view === "shared"
            ? "Nothing has been shared with you yet. When someone shares a map with your email, it shows up here."
            : `Nothing in ${VIEWS.find((v) => v.id === view)?.label.toLowerCase()}.`;
  const canCreate = (view === "active" || inFolder) && !searching;
  return (
    <div className="card flex flex-col items-center gap-4 px-6 py-16 text-center">
      <Network className="h-12 w-12 text-slate-300 dark:text-slate-600" aria-hidden />
      <p className="text-slate-500">{message}</p>
      {canCreate && (
        <button className="btn-primary" onClick={onCreate}>
          <Plus className="h-4 w-4" /> {inFolder ? "New map here" : "Create your first map"}
        </button>
      )}
    </div>
  );
}
