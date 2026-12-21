import clsx from "clsx";
import { LayoutGrid, List, Network, Plus, Search, Star } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCreateMap, useMaps } from "@/api/maps";
import { useDebounced } from "@/hooks/useDebounced";
import { useUiStore } from "@/store/uiStore";
import type { MapSort, MapSummary, MapView } from "@/types/api";

const VIEWS: { id: MapView; label: string }[] = [
  { id: "active", label: "All maps" },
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

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function DashboardPage() {
  const [view, setView] = useState<MapView>("active");
  const [sort, setSort] = useState<MapSort>("updated_desc");
  const [query, setQuery] = useState("");
  const q = useDebounced(query, 250);
  const { dashboardLayout, setDashboardLayout } = useUiStore();
  const maps = useMaps({ view, sort, q });
  const createMap = useCreateMap();
  const navigate = useNavigate();

  const onCreate = () =>
    createMap.mutate("Untitled map", { onSuccess: (m) => navigate(`/maps/${m.id}`) });

  return (
    <div className="mx-auto flex max-w-6xl gap-8 px-4 py-8">
      <nav aria-label="Map views" className="hidden w-44 shrink-0 md:block">
        <button
          className="btn-primary mb-4 w-full"
          onClick={onCreate}
          disabled={createMap.isPending}
        >
          <Plus className="h-4 w-4" /> New map
        </button>
        <ul className="space-y-1">
          {VIEWS.map((v) => (
            <li key={v.id}>
              <button
                className={clsx(
                  "w-full rounded-lg px-3 py-2 text-left text-sm",
                  view === v.id
                    ? "bg-brand-50 font-medium text-brand-700 dark:bg-brand-900/40 dark:text-brand-200"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
                )}
                aria-current={view === v.id ? "page" : undefined}
                onClick={() => setView(v.id)}
              >
                {v.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section className="min-w-0 flex-1">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-2xl font-semibold">
            {VIEWS.find((v) => v.id === view)?.label}
          </h1>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input w-56 pl-9"
              placeholder="Search maps"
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
          <button className="btn-primary md:hidden" onClick={onCreate} aria-label="New map">
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {maps.isLoading && <p className="text-sm text-slate-500">Loading maps…</p>}
        {maps.isError && (
          <p role="alert" className="text-sm text-red-600">
            Could not load maps: {maps.error.message}
          </p>
        )}
        {maps.data && maps.data.length === 0 && (
          <EmptyState view={view} searching={q.trim().length > 0} onCreate={onCreate} />
        )}
        {maps.data && maps.data.length > 0 && (
          <ul
            className={clsx(
              dashboardLayout === "grid"
                ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                : "card divide-y divide-slate-200 dark:divide-slate-800",
            )}
          >
            {maps.data.map((m) =>
              dashboardLayout === "grid" ? (
                <MapCard key={m.id} map={m} />
              ) : (
                <MapRow key={m.id} map={m} />
              ),
            )}
          </ul>
        )}
      </section>
    </div>
  );
}

function MapCard({ map }: { map: MapSummary }) {
  return (
    <li>
      <Link
        to={`/maps/${map.id}`}
        className="card block overflow-hidden transition hover:shadow-md"
      >
        <div className="flex h-36 items-center justify-center bg-gradient-to-br from-brand-50 to-slate-100 dark:from-slate-800 dark:to-slate-900">
          <Network className="h-10 w-10 text-brand-400" aria-hidden />
        </div>
        <div className="flex items-start gap-2 p-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{map.title}</div>
            <div className="text-xs text-slate-500">
              Edited {timeFormat.format(new Date(map.updated_at))}
            </div>
          </div>
          {map.is_starred && (
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-label="Starred" />
          )}
        </div>
      </Link>
    </li>
  );
}

function MapRow({ map }: { map: MapSummary }) {
  return (
    <li>
      <Link
        to={`/maps/${map.id}`}
        className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
      >
        <Network className="h-5 w-5 text-brand-400" aria-hidden />
        <span className="flex-1 truncate font-medium">{map.title}</span>
        {map.is_starred && (
          <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-label="Starred" />
        )}
        <span className="text-xs text-slate-500">
          {timeFormat.format(new Date(map.updated_at))}
        </span>
      </Link>
    </li>
  );
}

function EmptyState({
  view,
  searching,
  onCreate,
}: {
  view: MapView;
  searching: boolean;
  onCreate: () => void;
}) {
  const message = searching
    ? "No maps match your search."
    : view === "active"
      ? "You don't have any maps yet."
      : `Nothing in ${VIEWS.find((v) => v.id === view)?.label.toLowerCase()}.`;
  return (
    <div className="card flex flex-col items-center gap-4 px-6 py-16 text-center">
      <Network className="h-12 w-12 text-slate-300 dark:text-slate-600" aria-hidden />
      <p className="text-slate-500">{message}</p>
      {view === "active" && !searching && (
        <button className="btn-primary" onClick={onCreate}>
          <Plus className="h-4 w-4" /> Create your first map
        </button>
      )}
    </div>
  );
}
