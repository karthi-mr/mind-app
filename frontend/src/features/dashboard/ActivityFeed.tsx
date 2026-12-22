/** Recent changes across every map you can open: yours, shared with you, and your teams'. */
import { Activity } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { type ActivityItem, useActivity } from "@/api/changes";

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function byDay(items: ActivityItem[]): [string, ActivityItem[]][] {
  const groups = new Map<string, ActivityItem[]>();
  for (const a of items) {
    const day = dayFormat.format(new Date(a.updated_at));
    groups.set(day, [...(groups.get(day) ?? []), a]);
  }
  return [...groups.entries()];
}

export function ActivityFeed() {
  const [othersOnly, setOthersOnly] = useState(false);
  const feed = useActivity(othersOnly);
  const all = feed.data?.pages.flat() ?? [];

  return (
    <section className="min-w-0 flex-1" aria-label="Activity">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto flex items-center gap-3 text-4xl font-extrabold tracking-tight">
          <Activity className="h-8 w-8 shrink-0 text-brand-500" aria-hidden />
          <span className="text-brand-gradient pb-1">Activity</span>
        </h1>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={othersOnly}
            onChange={(e) => setOthersOnly(e.target.checked)}
          />
          Only other people&apos;s changes
        </label>
      </div>
      <p className="mb-6 text-sm text-slate-500">
        What changed on your maps, maps shared with you and your teams&apos; maps. Open a map&apos;s
        Change history to undo something.
      </p>
      {feed.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {feed.isError && (
        <p role="alert" className="text-sm text-red-600">
          Couldn&apos;t load activity: {feed.error.message}
        </p>
      )}
      {feed.data && all.length === 0 && (
        <p className="text-sm text-slate-500">
          {othersOnly ? "Nobody else has changed your maps yet." : "No changes recorded yet."}
        </p>
      )}
      {byDay(all).map(([day, items]) => (
        <div key={day} className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{day}</h2>
          <ol className="card divide-y divide-slate-100 dark:divide-white/5" aria-label={day}>
            {items.map((a) => (
              <li key={a.id} className="flex gap-3 p-3">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white"
                  aria-hidden
                >
                  {initials(a.user_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="font-semibold">{a.user_name}</span>
                    <span className="text-slate-500">
                      {a.is_undo ? "undid a change in" : "changed"}
                    </span>
                    <Link
                      to={`/maps/${a.map_id}?sheet=${a.sheet_id}`}
                      className="font-semibold text-brand-700 hover:underline dark:text-brand-300"
                    >
                      {a.map_title}
                    </Link>
                    <span className="text-xs text-slate-500">
                      {timeFormat.format(new Date(a.updated_at))}
                      {a.sheet_title !== "Sheet 1" && ` · ${a.sheet_title}`}
                    </span>
                  </div>
                  <ul className="mt-0.5 space-y-0.5 text-sm text-slate-700 dark:text-slate-300">
                    {a.items.map((line, i) => (
                      <li key={i} className={a.undone_at ? "line-through opacity-60" : ""}>
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </div>
      ))}
      {feed.hasNextPage && (
        <button
          className="btn-ghost w-full justify-center"
          disabled={feed.isFetchingNextPage}
          onClick={() => void feed.fetchNextPage()}
        >
          {feed.isFetchingNextPage ? "Loading…" : "Show older activity"}
        </button>
      )}
    </section>
  );
}
