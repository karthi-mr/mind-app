/** Labels used across all maps: a sidebar list and the topics carrying one label. */
import { Tag } from "lucide-react";
import { Link } from "react-router-dom";
import { topicHref, useLabelTopics, useLabels } from "@/api/links";

const SHOWN = 12;

export function LabelList({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (label: string) => void;
}) {
  const labels = useLabels();
  if (!labels.data?.length) return null;
  return (
    <div className="mt-6">
      <h2 className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Labels
      </h2>
      <ul className="space-y-0.5">
        {labels.data.slice(0, selected ? undefined : SHOWN).map((l) => (
          <li key={l.label}>
            <button
              type="button"
              aria-current={selected === l.label ? "page" : undefined}
              onClick={() => onSelect(l.label)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${
                selected === l.label
                  ? "bg-slate-100 font-medium dark:bg-slate-800"
                  : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50"
              }`}
            >
              <Tag className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{l.label}</span>
              <span className="text-xs tabular-nums text-slate-400">{l.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LabelResults({ label }: { label: string }) {
  const topics = useLabelTopics(label);
  const maps = new Set(topics.data?.map((h) => h.map_id)).size;
  return (
    <section className="min-w-0 flex-1">
      <h1 className="mb-1 flex items-center gap-2 text-2xl font-semibold">
        <Tag className="h-6 w-6 shrink-0 text-slate-400" aria-hidden />
        <span className="truncate">{label}</span>
      </h1>
      <p className="mb-6 text-sm text-slate-500">
        {topics.data
          ? `${topics.data.length} ${topics.data.length === 1 ? "topic" : "topics"} in ${maps} ${maps === 1 ? "map" : "maps"}`
          : "Loading…"}
      </p>
      {topics.data && topics.data.length > 0 && (
        <ul
          className="card divide-y divide-slate-200 dark:divide-slate-800"
          aria-label="Topics with this label"
        >
          {topics.data.map((h) => (
            <li key={`${h.sheet_id}:${h.topic_id}`}>
              <Link
                to={topicHref(h)}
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
      )}
    </section>
  );
}
