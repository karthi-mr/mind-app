/** Workload: each person's open tasks by week, across a team's maps or all of yours, showing
who has too much and who has room. Tasks can be handed over from here. */
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Scale, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { topicHref } from "@/api/links";
import { MAX_TASKS, type TaskItem, isoDay, useAssignTask, useTasks } from "@/api/tasks";
import { useTeamMembers, useTeams } from "@/api/teams";
import { toast } from "@/components/toastStore";
import { personLoads, savedLimit, saveLimit, weekOf } from "./personLoads";

const WEEKS = 6;
const dayFormat = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const showDay = (day: string) => dayFormat.format(new Date(`${day.slice(0, 10)}T00:00:00Z`));
const tasksWord = (n: number) => `${n} task${n === 1 ? "" : "s"}`;

export function Workload() {
  const [params, setParams] = useSearchParams();
  const scope = params.get("scope");
  const setScope = (id: string) =>
    setParams(id ? { workload: "1", scope: id } : { workload: "1" }, { replace: true });
  const teams = useTeams();
  const members = useTeamMembers(scope);
  const tasks = useTasks(false, scope);
  const assign = useAssignTask();
  const today = isoDay(new Date());
  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(savedLimit);
  const [picked, setPicked] = useState<{ person: string; column: string } | null>(null);

  const weeks = useMemo(
    () => Array.from({ length: WEEKS }, (_, i) => weekOf(today, offset + i)),
    [today, offset],
  );
  const people = useMemo(() => (members.data ?? []).map((m) => m.display_name), [members.data]);
  const rows = useMemo(
    () => personLoads(tasks.data ?? [], people, weeks, today),
    [tasks.data, people, weeks, today],
  );
  const names = rows.filter((r) => r.key).map((r) => r.name);

  const columns = [
    { id: "overdue", label: "Overdue" },
    ...weeks.map((w) => ({
      id: w,
      label: w === weekOf(today) ? "This week" : `Week of ${showDay(w)}`,
    })),
    { id: "undated", label: "No date" },
  ];
  const listFor = (row: (typeof rows)[number], column: string): TaskItem[] =>
    column === "overdue"
      ? row.overdue
      : column === "undated"
        ? row.undated
        : (row.weeks[weeks.indexOf(column)] ?? []);

  const pickedRow = picked && rows.find((r) => r.key === picked.person);
  const pickedColumn = picked && columns.find((c) => c.id === picked.column);

  const handOver = (t: TaskItem, assignee: string) =>
    assign.mutate(
      { sheet_id: t.sheet_id, topic_id: t.topic_id, assignee },
      {
        onSuccess: () => toast(assignee ? `Given to ${assignee}` : "Nobody has it now", "success"),
        onError: (e) => toast(e.message, "error"),
      },
    );

  return (
    <section className="min-w-0 flex-1" aria-label="Workload">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto flex items-center gap-3 text-4xl font-extrabold tracking-tight">
          <Scale className="h-8 w-8 shrink-0 text-brand-500" aria-hidden />
          <span className="text-brand-gradient pb-1">Workload</span>
        </h1>
        <select
          className="input w-auto rounded-full"
          aria-label="Whose maps"
          value={scope ?? ""}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="">All my maps</option>
          {teams.data?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          A full week is
          <input
            type="number"
            min={1}
            max={99}
            className="input w-16 px-2 py-1.5 text-center"
            aria-label="Tasks in a full week"
            value={limit}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              if (n < 1 || n > 99) return;
              setLimit(n);
              saveLimit(n);
            }}
          />
          tasks
        </label>
        <div className="flex items-center gap-1 rounded-full bg-white p-1 shadow-card dark:bg-slate-900">
          <button
            className="btn-ghost px-2 py-1"
            aria-label="Earlier weeks"
            onClick={() => setOffset((o) => o - WEEKS)}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button className="btn-ghost px-3 py-1 text-sm" onClick={() => setOffset(0)}>
            Today
          </button>
          <button
            className="btn-ghost px-2 py-1"
            aria-label="Later weeks"
            onClick={() => setOffset((o) => o + WEEKS)}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        {tasks.isLoading
          ? "Loading…"
          : tasks.isError
            ? `Could not load tasks: ${tasks.error.message}`
            : rows.length
              ? "Open tasks by who they're assigned to. A task counts in every week it runs through. Choose a number to see the tasks."
              : "No open tasks here yet. Give a topic a due date and an assignee in the inspector's Topic tab, and it shows up here."}
        {(tasks.data?.length ?? 0) >= MAX_TASKS &&
          ` Only the first ${MAX_TASKS} tasks are counted.`}
      </p>

      {rows.length > 0 && (
        <div className="card overflow-x-auto" tabIndex={0} role="group" aria-label="Workload table">
          <table className="w-full min-w-3xl border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th scope="col" className="px-4 py-3 text-left">
                  Person
                </th>
                {columns.map((c) => (
                  <th key={c.id} scope="col" className="px-1 py-3 text-center">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.key || "nobody"}
                  className="border-b border-slate-100 last:border-0 dark:border-white/5"
                >
                  <th scope="row" className="max-w-48 px-4 py-2 text-left font-semibold">
                    <div className={clsx("truncate", !row.key && "font-normal italic")}>
                      {row.name}
                    </div>
                    <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      {row.total ? `${row.total} open` : "Free"}
                    </div>
                  </th>
                  {columns.map((c) => {
                    const n = listFor(row, c.id).length;
                    const week = c.id !== "overdue" && c.id !== "undated";
                    const over = week && row.key !== "" && n > limit;
                    const full = week && row.key !== "" && n === limit;
                    const active = picked?.person === row.key && picked.column === c.id;
                    return (
                      <td key={c.id} className="p-1 text-center">
                        {n === 0 ? (
                          <span className="text-slate-400" aria-label="none">
                            –
                          </span>
                        ) : (
                          <button
                            className={clsx(
                              "inline-flex min-w-14 items-center justify-center gap-1 rounded-xl px-3 py-2 font-semibold tabular-nums",
                              over || c.id === "overdue"
                                ? "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200"
                                : full
                                  ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
                                  : week
                                    ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200"
                                    : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200",
                              active && "ring-2 ring-slate-500 dark:ring-slate-300",
                            )}
                            aria-expanded={active}
                            aria-label={`${row.name}, ${c.label}: ${tasksWord(n)}${over ? ", too much" : full ? ", full" : ""}`}
                            onClick={() =>
                              setPicked(active ? null : { person: row.key, column: c.id })
                            }
                          >
                            {over && <TriangleAlert className="h-3.5 w-3.5" aria-hidden />}
                            {n}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pickedRow && pickedColumn && (
        <section className="mt-6" aria-label="Chosen tasks">
          <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
            {pickedRow.name} · {pickedColumn.label}
          </h2>
          <ul className="card divide-y divide-slate-200 dark:divide-slate-800">
            {listFor(pickedRow, pickedColumn.id).map((t) => (
              <li
                key={`${t.sheet_id}:${t.topic_id}`}
                className="flex flex-wrap items-center gap-3 px-4 py-2.5"
              >
                <Link
                  to={topicHref({ ...t, text: t.title })}
                  className="min-w-0 flex-1 rounded-sm hover:underline"
                >
                  <div className="truncate text-sm">{t.title}</div>
                  <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {t.map_title}
                    {t.start ? ` · from ${showDay(t.start)}` : ""}
                    {t.due ? ` · due ${showDay(t.due)}` : ""}
                  </div>
                </Link>
                {t.can_edit && (
                  <select
                    className="input w-auto py-1.5"
                    aria-label={`Assigned to: ${t.title}`}
                    value={pickedRow.key ? pickedRow.name : ""}
                    onChange={(e) => handOver(t, e.target.value)}
                  >
                    <option value="">Nobody</option>
                    {names.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            ))}
            {listFor(pickedRow, pickedColumn.id).length === 0 && (
              <li className="px-4 py-3 text-sm text-slate-500">No tasks left here.</li>
            )}
          </ul>
        </section>
      )}
    </section>
  );
}
