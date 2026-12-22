/** Every task across your maps and maps shared with you, grouped by when it's due. */
import { CalendarClock, ListChecks, Hourglass } from "lucide-react";
import { describeRepeat } from "@/lib/recurrence";
import { useState } from "react";
import { Link } from "react-router-dom";
import { topicHref } from "@/api/links";
import { type TaskGroup, type TaskItem, taskGroup, useSetTaskDone, useTasks } from "@/api/tasks";

const GROUPS: { id: TaskGroup; label: string }[] = [
  { id: "overdue", label: "Overdue" },
  { id: "today", label: "Today" },
  { id: "week", label: "Next 7 days" },
  { id: "later", label: "Later" },
  { id: "undated", label: "No due date" },
  { id: "done", label: "Done" },
];

const dueFormat = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function MyTasks() {
  const [showDone, setShowDone] = useState(false);
  const tasks = useTasks(showDone);
  const setDone = useSetTaskDone();
  // Ticks show at once, before the list catches up with the server.
  const [ticking, setTicking] = useState<Record<string, boolean>>({});
  const tick = (t: TaskItem, done: boolean) => {
    const key = `${t.sheet_id}:${t.topic_id}`;
    setTicking((m) => ({ ...m, [key]: done }));
    setDone.mutate(
      { sheet_id: t.sheet_id, topic_id: t.topic_id, done },
      {
        onSettled: () =>
          setTicking((m) => {
            const { [key]: _gone, ...rest } = m;
            return rest;
          }),
      },
    );
  };
  const today = new Date();
  const grouped = new Map<TaskGroup, TaskItem[]>();
  for (const t of tasks.data ?? []) {
    const g = taskGroup(t, today);
    grouped.set(g, [...(grouped.get(g) ?? []), t]);
  }
  const open = (tasks.data ?? []).filter((t) => !t.done).length;

  return (
    <section className="min-w-0 flex-1">
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto flex items-center gap-2 text-2xl font-semibold">
          <ListChecks className="h-6 w-6 shrink-0 text-slate-400" aria-hidden />
          My tasks
        </h1>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={showDone}
            onChange={(e) => setShowDone(e.target.checked)}
          />
          Show done
        </label>
      </div>
      <p className="mb-6 text-sm text-slate-500">
        {tasks.data
          ? tasks.data.length
            ? `${open} open task${open === 1 ? "" : "s"} across your maps and maps shared with you.`
            : "No tasks yet. Add task details to a topic in the inspector's Topic tab, and it shows up here."
          : "Loading…"}
      </p>
      {GROUPS.map(({ id, label }) => {
        const list = grouped.get(id);
        if (!list?.length) return null;
        return (
          <div key={id} className="mb-6">
            <h2
              className={`mb-2 text-sm font-semibold ${
                id === "overdue"
                  ? "text-red-700 dark:text-red-400"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {label} <span className="font-normal text-slate-500">({list.length})</span>
            </h2>
            <ul className="card divide-y divide-slate-200 dark:divide-slate-800" aria-label={label}>
              {list.map((t) => (
                <li
                  key={`${t.sheet_id}:${t.topic_id}`}
                  className="flex items-center gap-3 px-4 py-2.5"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0"
                    checked={ticking[`${t.sheet_id}:${t.topic_id}`] ?? t.done}
                    disabled={!t.can_edit}
                    title={t.can_edit ? undefined : "You can view this map but not change it"}
                    aria-label={`${t.done ? "Mark not done" : "Mark done"}: ${t.title}`}
                    onChange={(e) => tick(t, e.target.checked)}
                  />
                  <Link
                    to={topicHref({ ...t, text: t.title })}
                    className="min-w-0 flex-1 rounded hover:underline"
                  >
                    <div
                      className={`truncate text-sm ${t.done ? "text-slate-500 line-through" : ""}`}
                    >
                      {t.title}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {t.map_title}
                      {t.sheet_title && t.sheet_title !== "Sheet 1" ? ` · ${t.sheet_title}` : ""}
                      {t.assignee ? ` · ${t.assignee}` : ""}
                      {t.progress != null && !t.done && t.progress > 0 ? ` · ${t.progress}%` : ""}
                      {t.repeat ? ` · ${describeRepeat(t.repeat).toLowerCase()}` : ""}
                    </div>
                    {!t.done && !!t.blocked_by?.length && (
                      <div className="mt-0.5 flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300">
                        <Hourglass className="h-3 w-3 shrink-0" aria-hidden />
                        <span className="truncate">Waiting for {t.blocked_by.join(", ")}</span>
                      </div>
                    )}
                  </Link>
                  {t.due && (
                    <span
                      className={`flex shrink-0 items-center gap-1 text-xs ${
                        id === "overdue" ? "text-red-700 dark:text-red-400" : "text-slate-500"
                      }`}
                    >
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                      <time dateTime={t.due}>
                        {dueFormat.format(new Date(`${t.due}T00:00:00Z`))}
                      </time>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
