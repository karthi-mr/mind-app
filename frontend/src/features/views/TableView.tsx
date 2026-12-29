/**
 * Every topic as a row: sort by any column, filter by text, edit cells in place. Custom fields
 * are columns. Edits go through the shared document store, so undo and live editing work.
 */
import clsx from "clsx";
import { ArrowDown, ArrowUp, Columns3, Network } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { CommitInput, FieldInput } from "@/features/fields/FieldInput";
import { FieldsDialog } from "@/features/fields/FieldsDialog";
import { edit } from "@/features/inspector/inspectorState";
import { setTask } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import { fieldsOf, fieldTotals, formatFieldValue } from "@/store/fieldOps";
import { setTitle } from "@/store/topicOps";
import type { FieldDef, TaskInfo, Topic } from "@/types/sheet";
import { columnSum, type Sort, type SortKey, tableRows } from "./table";
import { revealTopic } from "./viewCommands";
import { useViewStore } from "./viewStore";

/** Rows drawn at once; a long table grows by this many. */
const PAGE = 200;

const cell =
  "w-full min-w-0 rounded-sm border border-transparent bg-transparent px-1.5 py-1 text-sm hover:border-slate-300 focus:border-slate-400 focus:bg-white focus:outline-hidden disabled:hover:border-transparent dark:hover:border-slate-600 dark:focus:border-slate-500 dark:focus:bg-slate-900";
const td = "border-b border-slate-100 px-1.5 py-0.5 align-middle dark:border-white/5";

interface RowProps {
  topic: Topic;
  depth: number;
  fields: FieldDef[];
  /** Branch totals, joined in field order: a plain text so unchanged rows aren't redrawn. */
  totals: string;
  selected: boolean;
  readOnly: boolean;
}

const Row = memo(function Row({ topic, depth, fields, totals, selected, readOnly }: RowProps) {
  const task = topic.task;
  const name = topic.title || "Untitled";
  const update = (patch: Partial<TaskInfo>) =>
    edit("Edit task", (d) => setTask(d, topic.id, patch));
  const total = totals.split("\u0001");
  return (
    <tr
      className={clsx("group", selected && "bg-slate-100 dark:bg-white/10")}
      onFocus={() => {
        if (!selected) useDocStore.getState().select([topic.id]);
      }}
      data-table-row={topic.id}
    >
      <th scope="row" className={clsx(td, "min-w-64 text-left font-normal")}>
        <div className="flex items-center gap-1" style={{ paddingLeft: Math.min(depth, 8) * 14 }}>
          <CommitInput
            className={clsx(cell, depth === 0 && "font-semibold")}
            aria-label={`Title of ${name}`}
            disabled={readOnly}
            maxLength={10_000}
            value={topic.title}
            onCommit={(text) => edit("Rename topic", (d) => setTitle(d, topic.id, text.trim()))}
          />
          <button
            type="button"
            className="btn-ghost shrink-0 p-1 opacity-60 group-hover:opacity-100"
            aria-label={`Show ${name} on the map`}
            title="Show on the map"
            onClick={() => {
              useViewStore.getState().setView("map");
              revealTopic(topic.id);
            }}
          >
            <Network className="h-3.5 w-3.5" />
          </button>
        </div>
      </th>
      <td className={clsx(td, "max-w-48 truncate text-xs text-slate-600 dark:text-slate-300")}>
        {topic.labels.join(", ")}
      </td>
      {(["start", "due"] as const).map((key) => (
        <td key={key} className={td}>
          <input
            type="date"
            className={clsx(cell, "w-36", !task?.[key] && "text-slate-500 dark:text-slate-400")}
            aria-label={`${key === "start" ? "Start" : "Due"} date of ${name}`}
            disabled={readOnly}
            value={task?.[key] ?? ""}
            onChange={(e) => update({ [key]: e.target.value || null })}
          />
        </td>
      ))}
      <td className={td}>
        <CommitInput
          className={clsx(cell, "w-32")}
          aria-label={`Assignee of ${name}`}
          disabled={readOnly}
          maxLength={200}
          value={task?.assignee ?? ""}
          onCommit={(text) => update({ assignee: text.trim() || null })}
        />
      </td>
      <td className={clsx(td, "whitespace-nowrap")}>
        <label className="flex items-center gap-2 text-xs tabular-nums text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-500"
            aria-label={`${name} is done`}
            disabled={readOnly}
            checked={task?.done ?? false}
            onChange={(e) =>
              update(e.target.checked ? { done: true } : { done: false, progress: 0 })
            }
          />
          {task ? `${task.done ? 100 : (task.progress ?? 0)}%` : ""}
        </label>
      </td>
      {fields.map((f, i) => (
        <td key={f.id} className={td}>
          <div className="flex items-center gap-2">
            <FieldInput
              topic={topic}
              field={f}
              disabled={readOnly}
              className={clsx(cell, f.kind === "number" ? "w-24 text-right" : "w-36")}
              label={`${f.name} of ${name}`}
            />
            {total[i] && (
              <span className="whitespace-nowrap text-xs text-slate-500" title="With its subtopics">
                Σ {total[i]}
              </span>
            )}
          </div>
        </td>
      ))}
    </tr>
  );
});

export function TableView() {
  const sheet = useDocStore((s) => s.sheet);
  const selection = useDocStore((s) => s.selection);
  const readOnly = useDocStore((s) => s.readOnly);
  const [query, setQuery] = useState("");
  const [tasksOnly, setTasksOnly] = useState(false);
  const [sort, setSort] = useState<Sort | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [fieldsOpen, setFieldsOpen] = useState(false);

  const rows = useMemo(
    () => (sheet ? tableRows(sheet, query, sort, tasksOnly) : []),
    [sheet, query, sort, tasksOnly],
  );
  const totals = useMemo(
    () =>
      sheet
        ? fieldsOf(sheet).map((f) =>
            f.kind === "number" && f.total ? fieldTotals(sheet, f.id) : null,
          )
        : [],
    [sheet],
  );
  if (!sheet) return null;
  const fields = sheet.fields ?? NO_FIELDS;
  const sums = fields.map((f) => (f.kind === "number" ? columnSum(rows, f.id) : null));

  // First click sorts up, the second down, the third goes back to map order.
  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s?.key !== key ? { key, descending: false } : s.descending ? null : { key, descending: true },
    );
  const heading = (key: SortKey, label: string) => {
    const on = sort?.key === key;
    return (
      <th
        key={key}
        scope="col"
        aria-sort={on ? (sort.descending ? "descending" : "ascending") : "none"}
        className="sticky top-0 z-10 border-b border-slate-200 bg-white px-1.5 py-1.5 text-left dark:border-slate-800 dark:bg-slate-950"
      >
        <button
          type="button"
          className="flex items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
          onClick={() => toggleSort(key)}
        >
          {label}
          {on &&
            (sort.descending ? (
              <ArrowDown className="h-3 w-3" aria-hidden />
            ) : (
              <ArrowUp className="h-3 w-3" aria-hidden />
            ))}
        </button>
      </th>
    );
  };

  return (
    <div
      className="mf-surface flex h-full flex-col bg-white dark:bg-slate-950"
      data-main-view
      tabIndex={-1}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-2 dark:border-slate-800">
        <h2 className="text-sm font-semibold">Table</h2>
        <input
          id="mf-table-filter"
          type="search"
          className="input h-8 w-52 py-0 text-sm"
          aria-label="Filter rows"
          placeholder="Filter rows"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={tasksOnly}
            onChange={(e) => setTasksOnly(e.target.checked)}
          />
          Tasks only
        </label>
        <span className="text-xs text-slate-500" role="status">
          {rows.length} {rows.length === 1 ? "topic" : "topics"}
        </span>
        <div className="flex-1" />
        {!readOnly && (
          <button
            type="button"
            className="btn-ghost h-8 text-xs"
            onClick={() => setFieldsOpen(true)}
          >
            <Columns3 className="h-4 w-4" /> Fields…
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto" tabIndex={0} aria-label="Topics table">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              {heading("title", "Topic")}
              {heading("labels", "Labels")}
              {heading("start", "Start")}
              {heading("due", "Due")}
              {heading("assignee", "Assignee")}
              {heading("progress", "Done")}
              {fields.map((f) => heading(f.id, f.name))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map(({ topic, depth }) => (
              <Row
                key={topic.id}
                topic={topic}
                depth={sort || query ? 0 : depth}
                fields={fields}
                totals={fields
                  .map((f, i) => {
                    const sum = totals[i]?.get(topic.id);
                    return sum === undefined || sum === topic.fields?.[f.id]
                      ? ""
                      : formatFieldValue(f, sum);
                  })
                  .join("\u0001")}
                selected={selection.includes(topic.id)}
                readOnly={readOnly}
              />
            ))}
          </tbody>
          {sums.some((n) => n !== null) && (
            <tfoot>
              <tr>
                <th
                  scope="row"
                  colSpan={6}
                  className="sticky bottom-0 border-t border-slate-200 bg-white px-3 py-2 text-left text-xs font-semibold dark:border-slate-800 dark:bg-slate-950"
                >
                  Sum of the rows shown
                </th>
                {fields.map((f, i) => (
                  <td
                    key={f.id}
                    className="sticky bottom-0 border-t border-slate-200 bg-white px-3 py-2 text-sm font-semibold tabular-nums dark:border-slate-800 dark:bg-slate-950"
                  >
                    {formatFieldValue(f, sums[i])}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
        {rows.length === 0 && (
          <p className="p-8 text-center text-sm text-slate-500">No topics match.</p>
        )}
        {rows.length > limit && (
          <div className="p-4 text-center">
            <button
              type="button"
              className="btn-ghost text-sm"
              onClick={() => setLimit((n) => n + PAGE)}
            >
              Show {Math.min(PAGE, rows.length - limit)} more
            </button>
          </div>
        )}
      </div>
      <FieldsDialog open={fieldsOpen} onOpenChange={setFieldsOpen} />
    </div>
  );
}

const NO_FIELDS: FieldDef[] = [];
