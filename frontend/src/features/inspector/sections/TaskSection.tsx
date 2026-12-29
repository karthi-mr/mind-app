import { Check, Hourglass, ListChecks, Repeat as RepeatIcon, Trash2, X } from "lucide-react";
import { describeRepeat } from "@/lib/recurrence";
import { setTask } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import { addWait, removeWait, waitsFor, wouldLoop } from "@/store/taskLinks";
import { topicsInOrder } from "@/features/views/search";
import type { Repeat, TaskInfo, Topic } from "@/types/sheet";
import { edit, fieldClass, labelClass } from "../inspectorState";
import { Section, SmallButton } from "../shared";

/** "Waiting for": the tasks that must finish before this one. */
function WaitingFor({ topic }: { topic: Topic }) {
  const sheet = useDocStore((s) => s.sheet);
  if (!sheet) return null;
  const waits = waitsFor(sheet, topic.id);
  const choices = topicsInOrder(sheet).filter(
    (id) => sheet.topics[id]?.task && !waits.includes(id) && !wouldLoop(sheet, topic.id, id),
  );
  const title = (id: string) => sheet.topics[id]?.title || "Untitled";
  return (
    <div>
      <label htmlFor="mf-task-waits" className={labelClass}>
        Waiting for
      </label>
      {waits.length > 0 && (
        <ul className="mb-1.5 space-y-1" aria-label="Waiting for">
          {waits.map((id) => (
            <li
              key={id}
              className="flex items-center gap-2 rounded-md bg-slate-50 px-2 py-1 text-sm dark:bg-slate-800/60"
            >
              {sheet.topics[id]?.task?.done ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Done" />
              ) : (
                <Hourglass className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-label="Not done" />
              )}
              <span className="min-w-0 flex-1 truncate">{title(id)}</span>
              <button
                type="button"
                className="rounded-sm p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                aria-label={`Stop waiting for ${title(id)}`}
                onClick={() => edit("Unlink tasks", (d) => removeWait(d, topic.id, id))}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <select
        id="mf-task-waits"
        className={fieldClass}
        value=""
        disabled={!choices.length}
        onChange={(e) => {
          const before = e.target.value;
          if (before) edit("Link tasks", (d) => void addWait(d, topic.id, before));
        }}
      >
        <option value="">{choices.length ? "Choose a task…" : "No other tasks to wait for"}</option>
        {choices.map((id) => (
          <option key={id} value={id}>
            {title(id).slice(0, 80)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function TaskSection({ topic }: { topic: Topic }) {
  const task = topic.task;
  const update = (patch: Partial<TaskInfo>, coalesce?: string) =>
    edit("Edit task", (d) => setTask(d, topic.id, patch), coalesce && `${coalesce}:${topic.id}`);
  const badDates = Boolean(task?.start && task.due && task.due < task.start);

  return (
    <Section
      id="task"
      title="Task"
      action={
        task && (
          <SmallButton
            aria-label="Remove task info"
            title="Remove task info"
            onClick={() => edit("Remove task", (d) => setTask(d, topic.id, null))}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </SmallButton>
        )
      }
    >
      {!task ? (
        <SmallButton onClick={() => update({ done: false })}>
          <ListChecks className="h-3.5 w-3.5" /> Add task info
        </SmallButton>
      ) : (
        <div className="space-y-2.5">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={task.done}
              onChange={(e) => update({ done: e.target.checked })}
              className="h-4 w-4 accent-brand-500"
            />
            Done
          </label>
          <div>
            <label htmlFor="mf-task-progress" className={labelClass}>
              Progress: {task.progress ?? 0}%
            </label>
            <input
              id="mf-task-progress"
              type="range"
              min={0}
              max={100}
              step={5}
              value={task.progress ?? 0}
              onChange={(e) => update({ progress: Number(e.target.value) }, "task-progress")}
              className="w-full accent-brand-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="mf-task-start" className={labelClass}>
                Start
              </label>
              <input
                id="mf-task-start"
                type="date"
                value={task.start ?? ""}
                onChange={(e) => update({ start: e.target.value || null })}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="mf-task-due" className={labelClass}>
                Due
              </label>
              <input
                id="mf-task-due"
                type="date"
                value={task.due ?? ""}
                min={task.start ?? undefined}
                onChange={(e) => update({ due: e.target.value || null })}
                aria-invalid={badDates}
                className={fieldClass}
              />
            </div>
          </div>
          {badDates && (
            <p role="alert" className="text-xs text-amber-600">
              The due date is before the start date.
            </p>
          )}
          <div>
            <label htmlFor="mf-task-repeat" className={labelClass}>
              Repeat
            </label>
            <div className="flex gap-2">
              <select
                id="mf-task-repeat"
                className={fieldClass}
                value={task.repeat ? "on" : "off"}
                onChange={(e) =>
                  update({ repeat: e.target.value === "on" ? { every: 1, unit: "week" } : null })
                }
              >
                <option value="off">Doesn&apos;t repeat</option>
                <option value="on">Repeats</option>
              </select>
            </div>
            {task.repeat && (
              <div className="mt-2 flex items-center gap-2 text-sm">
                <span>Every</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  aria-label="Repeat every"
                  value={task.repeat.every}
                  onChange={(e) => {
                    const every = Math.max(1, Math.min(99, Number(e.target.value) || 1));
                    update({ repeat: { ...(task.repeat as Repeat), every } }, "task-repeat");
                  }}
                  className={`${fieldClass} w-16`}
                />
                <select
                  aria-label="Repeat unit"
                  value={task.repeat.unit}
                  onChange={(e) =>
                    update({
                      repeat: {
                        ...(task.repeat as Repeat),
                        unit: e.target.value as Repeat["unit"],
                      },
                    })
                  }
                  className={fieldClass}
                >
                  <option value="day">{task.repeat.every === 1 ? "day" : "days"}</option>
                  <option value="week">{task.repeat.every === 1 ? "week" : "weeks"}</option>
                  <option value="month">{task.repeat.every === 1 ? "month" : "months"}</option>
                  <option value="year">{task.repeat.every === 1 ? "year" : "years"}</option>
                </select>
              </div>
            )}
            {task.repeat && (
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                <RepeatIcon className="h-3 w-3" aria-hidden /> {describeRepeat(task.repeat)}.
                Ticking it done moves it to the next date.
              </p>
            )}
          </div>
          <div>
            <label htmlFor="mf-task-assignee" className={labelClass}>
              Assignee
            </label>
            <input
              id="mf-task-assignee"
              placeholder="Name"
              maxLength={200}
              value={task.assignee ?? ""}
              onChange={(e) => update({ assignee: e.target.value || null }, "task-assignee")}
              className={fieldClass}
            />
          </div>
          <WaitingFor topic={topic} />
        </div>
      )}
    </Section>
  );
}
