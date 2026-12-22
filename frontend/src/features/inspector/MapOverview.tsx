/** Inspector sections about the map as a whole: counts, progress and the maps linking here. */
import { Link, useParams } from "react-router-dom";
import { topicHref, useBacklinks } from "@/api/links";
import { topicStats } from "@/store/stats";
import type { SheetContent } from "@/types/sheet";
import { Section } from "./shared";

function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
    >
      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${value}%` }} />
    </div>
  );
}

function StatGrid({
  sheet,
  rootId,
  label,
}: {
  sheet: SheetContent;
  rootId?: string;
  label: string;
}) {
  const s = topicStats(sheet, rootId);
  const rows: [string, number][] = [
    ["Topics", s.topics],
    ["Words", s.words],
    ["With notes", s.notes],
    ["Labels", s.labels],
    ["Links", s.links],
    ["Files", s.attachments],
  ];
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-3 gap-2 text-center" aria-label={`${label} counts`}>
        {rows.map(([name, n]) => (
          <div key={name} className="rounded-lg bg-slate-50 px-1 py-1.5 dark:bg-slate-800/60">
            <dt className="text-[11px] text-slate-500 dark:text-slate-400">{name}</dt>
            <dd className="text-sm font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      {s.progress !== null ? (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
            <span>
              {s.done} of {s.tasks} {s.tasks === 1 ? "task" : "tasks"} done
            </span>
            <span className="tabular-nums">{s.progress}%</span>
          </div>
          <ProgressBar value={s.progress} label={`${label} progress`} />
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">No tasks yet.</p>
      )}
    </div>
  );
}

export function OverviewSection({
  sheet,
  branchId,
}: {
  sheet: SheetContent;
  branchId: string | null;
}) {
  const branch = branchId ? sheet.topics[branchId] : null;
  return (
    <Section id="overview" title="Overview">
      <StatGrid sheet={sheet} label="Sheet" />
      {branch && (
        <div className="mt-3">
          <h4 className="mb-1.5 truncate text-xs font-medium text-slate-600 dark:text-slate-300">
            Branch: {branch.title || "Untitled"}
          </h4>
          <StatGrid sheet={sheet} rootId={branch.id} label="Branch" />
        </div>
      )}
    </Section>
  );
}

export function BacklinksSection() {
  const { mapId } = useParams();
  const links = useBacklinks(mapId);
  return (
    <Section id="backlinks" title="Linked from">
      {links.isLoading ? (
        <p className="text-xs text-slate-500">Loading…</p>
      ) : !links.data?.length ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No other map links here yet. Type [[ while editing a topic to link to a map.
        </p>
      ) : (
        <ul className="space-y-1">
          {links.data.map((h) => (
            <li key={`${h.sheet_id}:${h.topic_id}`}>
              <Link
                to={topicHref(h)}
                className="block rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <div className="truncate">{h.text}</div>
                <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {h.map_title} · {h.sheet_title}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
