import clsx from "clsx";
import {
  Archive,
  AtSign,
  Clock3,
  Folder,
  LayoutGrid,
  List,
  Activity,
  Menu as MenuIcon,
  CalendarDays,
  ListChecks,
  type LucideIcon,
  Network,
  Plus,
  Paperclip,
  Scale,
  Search,
  Star,
  Trash2,
  Users,
  UsersRound,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useFolders, useMaps, useTopicSearch } from "@/api/maps";
import { useTeams } from "@/api/teams";
import { EmptyTrashButton } from "@/features/dashboard/EmptyTrashButton";
import { FolderList } from "@/features/dashboard/FolderList";
import { LabelList, LabelResults } from "@/features/dashboard/Labels";
import { MentionResults } from "@/features/dashboard/Mentions";
import { MyTasks } from "@/features/dashboard/MyTasks";
import { TaskCalendar } from "@/features/dashboard/TaskCalendar";
import { Workload } from "@/features/dashboard/Workload";
import { ActivityFeed } from "@/features/dashboard/ActivityFeed";
import { folderPath } from "@/features/dashboard/folders";
import { MapCard, MapRow } from "@/features/dashboard/MapItems";
import { ImportButton } from "@/features/dashboard/ImportButton";
import { NewMapDialog } from "@/features/dashboard/NewMapDialog";
import { TeamDialog } from "@/features/dashboard/TeamDialog";
import { TeamList } from "@/features/dashboard/TeamList";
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

/** Icon and colour for each sidebar entry. */
const NAV_LOOK: Record<string, { icon: LucideIcon; chip: string }> = {
  active: {
    icon: LayoutGrid,
    chip: "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300",
  },
  recent: { icon: Clock3, chip: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300" },
  shared: {
    icon: Users,
    chip: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
  },
  starred: {
    icon: Star,
    chip: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  },
  archived: {
    icon: Archive,
    chip: "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300",
  },
  trash: { icon: Trash2, chip: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300" },
  tasks: {
    icon: ListChecks,
    chip: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  activity: {
    icon: Activity,
    chip: "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300",
  },
  calendar: {
    icon: CalendarDays,
    chip: "bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
  },
  workload: {
    icon: Scale,
    chip: "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300",
  },
  mentions: {
    icon: AtSign,
    chip: "bg-pink-100 text-pink-700 dark:bg-pink-500/20 dark:text-pink-300",
  },
};

function NavButton({
  look,
  label,
  active,
  onClick,
}: {
  look: string;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  const { icon: Icon, chip } = NAV_LOOK[look] ?? (NAV_LOOK.active as (typeof NAV_LOOK)[string]);
  return (
    <button
      className={clsx(
        "flex w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left text-sm font-semibold transition",
        active
          ? "bg-brand-gradient text-white shadow-glow"
          : "text-slate-700 hover:bg-white hover:shadow-card dark:text-slate-200 dark:hover:bg-white/10",
      )}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      <span
        className={clsx(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
          active ? "bg-white/20 text-white" : chip,
        )}
      >
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      {label}
    </button>
  );
}

function isView(v: string | null): v is DashView {
  return VIEWS.some((x) => x.id === v);
}

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const folderId = params.get("folder");
  const teamId = params.get("team");
  const label = params.get("label");
  const mentions = params.get("mentions") === "1";
  const myTasks = params.get("tasks") === "1";
  const calendar = params.get("calendar") === "1";
  const workload = params.get("workload") === "1";
  const activity = params.get("activity") === "1";
  const rawView = params.get("view");
  const view: DashView =
    folderId || teamId || label || mentions || myTasks || calendar || workload || activity
      ? "active"
      : isView(rawView)
        ? rawView
        : "active";
  const [sort, setSort] = useState<MapSort>("updated_desc");
  const [query, setQuery] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  // On a phone the sidebar is a drawer: choosing something in it, or Escape, closes it.
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => setNavOpen(false), [params]);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);
  const [teamOpen, setTeamOpen] = useState(false);
  const [openLast, setOpenLast] = useState(openLastOnStartup);
  const q = useDebounced(query, 250);
  const { dashboardLayout, setDashboardLayout } = useUiStore();
  const navigate = useNavigate();
  const folders = useFolders(teamId);
  const teams = useTeams();
  const team = teamId ? teams.data?.find((t) => t.id === teamId) : undefined;
  const maps = useMaps({
    view: view === "recent" ? "active" : view,
    sort,
    q,
    folderId,
    teamId,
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

  const select = (next: { view?: DashView; folder?: string | null; team?: string | null }) => {
    const p = new URLSearchParams();
    if (next.team) p.set("team", next.team);
    if (next.folder) p.set("folder", next.folder);
    else if (next.view && next.view !== "active") p.set("view", next.view);
    setParams(p);
  };

  const folderName = folderId ? folderPath(folders.data ?? [], folderId) || "Folder" : null;
  const heading = teamId
    ? [team?.name ?? "Team", folderName].filter(Boolean).join(" / ")
    : (folderName ?? VIEWS.find((v) => v.id === view)?.label);

  return (
    <div className="mx-auto flex max-w-7xl gap-10 px-4 py-10 max-md:flex-col max-md:gap-5 max-md:py-5 sm:px-6">
      <div className="flex gap-2 md:hidden">
        <button
          className="btn-ghost border border-slate-300 dark:border-slate-700"
          aria-expanded={navOpen}
          aria-controls="mf-dashboard-nav"
          onClick={() => setNavOpen(true)}
        >
          <MenuIcon className="h-4 w-4" /> Menu
        </button>
        <button className="btn-primary flex-1" onClick={() => setNewOpen(true)}>
          <Plus className="h-4 w-4" /> New map
        </button>
      </div>
      {navOpen && (
        <button
          className="fixed inset-0 z-40 bg-slate-950/40 md:hidden"
          aria-label="Close menu"
          onClick={() => setNavOpen(false)}
        />
      )}
      <nav
        id="mf-dashboard-nav"
        aria-label="Map views"
        className={clsx(
          "w-60 shrink-0 md:block",
          navOpen
            ? "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:w-72 max-md:overflow-y-auto max-md:bg-slate-50 max-md:p-4 max-md:shadow-lift max-md:dark:bg-slate-900"
            : "max-md:hidden",
        )}
      >
        <button className="btn-primary mb-2 w-full py-3 text-base" onClick={() => setNewOpen(true)}>
          <Plus className="h-5 w-5" /> New map
        </button>
        <ImportButton
          folderId={folderId}
          teamId={teamId}
          className="btn-ghost mb-5 w-full justify-center"
        />
        <ul className="space-y-1">
          {VIEWS.map((v) => {
            const active =
              !folderId &&
              !teamId &&
              !label &&
              !mentions &&
              !myTasks &&
              !calendar &&
              !workload &&
              !activity &&
              view === v.id;
            return (
              <li key={v.id}>
                <NavButton
                  look={v.id}
                  label={v.label}
                  active={active}
                  onClick={() => select({ view: v.id })}
                />
              </li>
            );
          })}
          <li className="pt-2">
            <NavButton
              look="tasks"
              label="My tasks"
              active={myTasks}
              onClick={() => setParams({ tasks: "1" })}
            />
          </li>
          <li>
            <NavButton
              look="calendar"
              label="Calendar"
              active={calendar}
              onClick={() => setParams({ calendar: "1" })}
            />
          </li>
          <li>
            <NavButton
              look="workload"
              label="Workload"
              active={workload}
              onClick={() => setParams({ workload: "1" })}
            />
          </li>
          <li>
            <NavButton
              look="activity"
              label="Activity"
              active={activity}
              onClick={() => setParams({ activity: "1" })}
            />
          </li>
          <li>
            <NavButton
              look="mentions"
              label="Mentions"
              active={mentions}
              onClick={() => setParams({ mentions: "1" })}
            />
          </li>
        </ul>
        {teamId ? (
          <FolderList
            key={teamId}
            teamId={teamId}
            title={`${team?.name ?? "Team"} folders`}
            selected={folderId}
            onSelect={(id) => select({ team: teamId, folder: id })}
          />
        ) : (
          <FolderList
            selected={folderId}
            onSelect={(id) => select(id ? { folder: id } : { view: "active" })}
          />
        )}
        <TeamList selected={teamId} onSelect={(id) => select({ team: id })} />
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
      ) : calendar ? (
        <TaskCalendar />
      ) : workload ? (
        <Workload />
      ) : activity ? (
        <ActivityFeed />
      ) : mentions ? (
        <MentionResults />
      ) : label ? (
        <LabelResults label={label} />
      ) : (
        <section className="min-w-0 flex-1">
          <div className="mb-8 flex flex-wrap items-end gap-3">
            <div className="mr-auto min-w-0">
              <h1 className="flex min-w-0 items-center gap-3 text-4xl font-extrabold tracking-tight">
                {teamId ? (
                  <UsersRound className="h-8 w-8 shrink-0 text-brand-500" aria-hidden />
                ) : (
                  folderId && <Folder className="h-8 w-8 shrink-0 text-brand-500" aria-hidden />
                )}
                <span className="text-brand-gradient truncate pb-1">{heading}</span>
              </h1>
              {shown && (
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  {shown.length} {shown.length === 1 ? "map" : "maps"}
                  {team &&
                    ` · ${team.member_count} ${team.member_count === 1 ? "member" : "members"}`}
                </p>
              )}
            </div>
            {team && (
              <button className="btn-ghost" onClick={() => setTeamOpen(true)}>
                <Users className="h-4 w-4" /> Manage team
              </button>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="input w-60 rounded-full pl-10"
                placeholder="Search maps, topics, files"
                aria-label="Search maps"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              className="input w-auto rounded-full pr-9"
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
              className="flex rounded-full bg-white p-1 shadow-card dark:bg-slate-900"
              role="group"
              aria-label="Layout"
            >
              <button
                className={clsx(
                  "btn-ghost px-3 py-1.5",
                  dashboardLayout === "grid" &&
                    "bg-brand-gradient text-white hover:bg-brand-gradient hover:text-white",
                )}
                aria-pressed={dashboardLayout === "grid"}
                aria-label="Grid view"
                onClick={() => setDashboardLayout("grid")}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                className={clsx(
                  "btn-ghost px-3 py-1.5",
                  dashboardLayout === "list" &&
                    "bg-brand-gradient text-white hover:bg-brand-gradient hover:text-white",
                )}
                aria-pressed={dashboardLayout === "list"}
                aria-label="List view"
                onClick={() => setDashboardLayout("list")}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
            <ImportButton
              folderId={folderId}
              teamId={teamId}
              className="btn-ghost md:hidden"
              compact
            />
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
              inTeam={teamId !== null}
              inFolder={folderId !== null}
              searching={searching}
              onCreate={() => setNewOpen(true)}
            />
          )}
          {shown && shown.length > 0 && (
            <ul
              className={clsx(
                dashboardLayout === "grid"
                  ? "grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3"
                  : "card divide-y divide-slate-100 overflow-hidden dark:divide-white/10",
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
            <section className="mt-8" aria-label="Matching topics and files">
              <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
                Matching topics and files
              </h2>
              <ul className="card divide-y divide-slate-200 dark:divide-slate-800">
                {hits.data.map((h) => (
                  <li key={`${h.sheet_id}:${h.topic_id}:${h.file ?? ""}`}>
                    <Link
                      to={`/maps/${h.map_id}?sheet=${h.sheet_id}&topic=${encodeURIComponent(h.topic_id)}`}
                      className="block px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      {h.file && (
                        <div className="flex items-center gap-1.5 text-sm font-medium">
                          <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                          <span className="truncate">{h.file}</span>
                        </div>
                      )}
                      {h.text && <div className="truncate text-sm">{h.text}</div>}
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
      <NewMapDialog open={newOpen} onOpenChange={setNewOpen} folderId={folderId} teamId={teamId} />
      {team && (
        <TeamDialog
          team={team}
          open={teamOpen}
          onOpenChange={setTeamOpen}
          onGone={() => select({ view: "active" })}
        />
      )}
    </div>
  );
}

function EmptyState({
  view,
  inTeam,
  inFolder,
  searching,
  onCreate,
}: {
  view: DashView;
  inTeam: boolean;
  inFolder: boolean;
  searching: boolean;
  onCreate: () => void;
}) {
  const message = searching
    ? "No maps match your search."
    : inFolder
      ? "This folder is empty."
      : inTeam
        ? "No maps in this team yet. Make one here, or move one in from its ⋯ menu."
        : view === "active"
          ? "You don't have any maps yet."
          : view === "recent"
            ? "Maps you open will show up here."
            : view === "shared"
              ? "Nothing has been shared with you yet. When someone shares a map with your email, it shows up here."
              : `Nothing in ${VIEWS.find((v) => v.id === view)?.label.toLowerCase()}.`;
  const canCreate = (view === "active" || inFolder) && !searching;
  return (
    <div className="card flex flex-col items-center gap-4 rounded-3xl px-6 py-16 text-center">
      <span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-brand-gradient text-white shadow-glow">
        <Network className="h-10 w-10" aria-hidden />
      </span>
      <p className="max-w-md font-medium text-slate-600 dark:text-slate-300">{message}</p>
      {canCreate && (
        <button className="btn-primary" onClick={onCreate}>
          <Plus className="h-4 w-4" />{" "}
          {inFolder || inTeam ? "New map here" : "Create your first map"}
        </button>
      )}
    </div>
  );
}
