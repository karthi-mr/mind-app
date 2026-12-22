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

/** Shared with the user directly (not through a team they're in). */
const isShared = (map: MapSummary) => !!map.role && map.role !== "owner" && !map.team_id;

function when(map: MapSummary): string {
  if (map.deleted_at) return `Deleted ${timeFormat.format(new Date(map.deleted_at))}`;
  if (map.team_id && map.owner_name) {
    return `Edited ${timeFormat.format(new Date(map.updated_at))} · ${map.owner_name}'s`;
  }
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

/** Each map gets one of these colours, picked from its id, so it keeps it. */
const TONES = [
  {
    wash: "from-orange-400 to-rose-500",
    soft: "from-orange-50 to-rose-100",
    chip: "bg-orange-100 text-orange-700",
  },
  {
    wash: "from-violet-500 to-fuchsia-500",
    soft: "from-violet-50 to-fuchsia-100",
    chip: "bg-violet-100 text-violet-700",
  },
  {
    wash: "from-sky-400 to-indigo-500",
    soft: "from-sky-50 to-indigo-100",
    chip: "bg-sky-100 text-sky-700",
  },
  {
    wash: "from-emerald-400 to-teal-500",
    soft: "from-emerald-50 to-teal-100",
    chip: "bg-emerald-100 text-emerald-700",
  },
  {
    wash: "from-amber-400 to-orange-500",
    soft: "from-amber-50 to-orange-100",
    chip: "bg-amber-100 text-amber-800",
  },
  {
    wash: "from-pink-400 to-rose-500",
    soft: "from-pink-50 to-rose-100",
    chip: "bg-pink-100 text-pink-700",
  },
] as const;

function toneFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length] as (typeof TONES)[number];
}

/** The map's saved picture on a soft tint, or a bold colour tile until it has one. */
function Thumbnail({ map }: { map: MapSummary }) {
  const [failed, setFailed] = useState(false);
  const tone = toneFor(map.id);
  if (!map.thumbnail_path || failed) {
    return (
      <div
        className={clsx(
          "relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br",
          tone.wash,
        )}
      >
        <span className="absolute -left-6 -top-8 h-28 w-28 rounded-full bg-white/15" aria-hidden />
        <span
          className="absolute -bottom-10 right-4 h-24 w-24 rounded-full bg-white/10"
          aria-hidden
        />
        <Network className="relative h-12 w-12 text-white drop-shadow" aria-hidden />
      </div>
    );
  }
  return (
    <div
      className={clsx(
        "flex h-full w-full items-center justify-center bg-gradient-to-br dark:from-slate-800 dark:to-slate-900",
        tone.soft,
      )}
    >
      <img
        src={thumbnailUrl(map.id, map.updated_at)}
        alt=""
        loading="lazy"
        className="h-full w-full object-contain p-3 transition duration-300 group-hover:scale-[1.04]"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

export function MapCard({ map }: { map: MapSummary }) {
  return (
    <li className="card group overflow-hidden rounded-3xl transition duration-200 hover:-translate-y-1 hover:shadow-lift">
      <Opener map={map} className="block h-40">
        <Thumbnail map={map} />
      </Opener>
      <div className="flex items-center gap-1 py-3 pl-4 pr-2">
        <Opener map={map} className="min-w-0 flex-1">
          <div className="truncate font-bold">{map.title}</div>
          <div className="truncate text-xs text-slate-500 dark:text-slate-400">{when(map)}</div>
        </Opener>
        <Actions map={map} />
      </div>
    </li>
  );
}

export function MapRow({ map }: { map: MapSummary }) {
  const tone = toneFor(map.id);
  return (
    <li className="flex items-center gap-2 pr-2 transition hover:bg-brand-50/60 dark:hover:bg-white/5">
      <Opener map={map} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
        <span
          className={clsx(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm",
            tone.wash,
          )}
        >
          <Network className="h-5 w-5" aria-hidden />
        </span>
        <span className="flex-1 truncate font-semibold">{map.title}</span>
        <span className="hidden text-xs text-slate-500 sm:block dark:text-slate-400">
          {when(map)}
        </span>
      </Opener>
      <Actions map={map} />
    </li>
  );
}
