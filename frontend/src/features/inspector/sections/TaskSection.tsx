import { ListChecks, Trash2 } from "lucide-react";
import { setTask } from "@/store/contentOps";
import type { TaskInfo, Topic } from "@/types/sheet";
import { edit, fieldClass, labelClass } from "../inspectorState";
import { Section, SmallButton } from "../shared";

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
        </div>
      )}
    </Section>
  );
}
