/** A map in the dashboard grid or list, with its star toggle and actions menu. */
import clsx from "clsx";
import { Network, Star } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { thumbnailUrl } from "@/api/io";
import { useMapAction } from "@/api/maps";
import type { MapSummary } from "@/types/api";
import { MapActionsMenu } from "./MapActionsMenu";
import { SharedMapMenu } from "./SharedMapMenu";

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const isShared = (map: MapSummary) => !!map.role && map.role !== "owner";

function when(map: MapSummary): string {
  if (map.deleted_at) return `Deleted ${timeFormat.format(new Date(map.deleted_at))}`;
  if (isShared(map)) {
    const access = map.role === "editor" ? "can edit" : "can view";
    return `${map.owner_name ?? "Someone"}'s map · you ${access}`;
  }
  return `Edited ${timeFormat.format(new Date(map.updated_at))}`;
}

/** Shared maps have one action: leave them. Starring and folders are the owner's. */
function Actions({ map }: { map: MapSummary }) {
  if (isShared(map)) return <SharedMapMenu map={map} />;
  return (
    <>
      <StarButton map={map} />
      <MapActionsMenu map={map} />
    </>
  );
}

function StarButton({ map }: { map: MapSummary }) {
  const action = useMapAction();
  if (map.deleted_at) return null;
  return (
    <button
      className="btn-ghost px-1.5 py-1"
      aria-label={map.is_starred ? `Unstar ${map.title}` : `Star ${map.title}`}
      aria-pressed={map.is_starred}
      onClick={() =>
        action.mutate({
          id: map.id,
          action: { kind: "update", body: { is_starred: !map.is_starred } },
        })
      }
    >
      <Star
        className={clsx(
          "h-4 w-4",
          map.is_starred ? "fill-amber-400 text-amber-400" : "text-slate-400",
        )}
      />
    </button>
  );
}

/** Trashed maps can't be opened (restore them first), so they aren't links. */
function Opener({
  map,
  className,
  children,
}: {
  map: MapSummary;
  className: string;
  children: React.ReactNode;
}) {
  if (map.deleted_at) return <div className={className}>{children}</div>;
  return (
    <Link to={`/maps/${map.id}`} className={className}>
      {children}
    </Link>
  );
}

/** The map's saved picture, or an icon until it has one (or if it fails to load). */
function Thumbnail({ map }: { map: MapSummary }) {
  const [failed, setFailed] = useState(false);
  if (!map.thumbnail_path || failed) {
    return <Network className="h-10 w-10 text-brand-400" aria-hidden />;
  }
  return (
    <img
      src={thumbnailUrl(map.id, map.updated_at)}
      alt=""
      loading="lazy"
      className="h-full w-full object-contain p-2"
      onError={() => setFailed(true)}
    />
  );
}

export function MapCard({ map }: { map: MapSummary }) {
  return (
    <li className="card overflow-hidden transition hover:shadow-md">
      <Opener map={map} className="block">
        <div className="flex h-32 items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-800 dark:to-slate-900">
          <Thumbnail map={map} />
        </div>
      </Opener>
      <div className="flex items-center gap-1 py-2 pl-3 pr-1.5">
        <Opener map={map} className="min-w-0 flex-1">
          <div className="truncate font-medium">{map.title}</div>
          <div className="text-xs text-slate-500">{when(map)}</div>
        </Opener>
        <Actions map={map} />
      </div>
    </li>
  );
}

export function MapRow({ map }: { map: MapSummary }) {
  return (
    <li className="flex items-center gap-2 pr-2 hover:bg-slate-50 dark:hover:bg-slate-800/50">
      <Opener map={map} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
        <Network className="h-5 w-5 shrink-0 text-brand-400" aria-hidden />
        <span className="flex-1 truncate font-medium">{map.title}</span>
        <span className="hidden text-xs text-slate-500 sm:block">{when(map)}</span>
      </Opener>
      <Actions map={map} />
    </li>
  );
}
