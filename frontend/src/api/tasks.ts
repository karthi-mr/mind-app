/** Tasks across every map you can open, and ticking them done from the list. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, json } from "./client";

export interface TaskItem {
  map_id: string;
  map_title: string;
  sheet_id: string;
  sheet_title: string;
  topic_id: string;
  title: string;
  start: string | null;
  due: string | null;
  assignee: string | null;
  progress: number | null;
  done: boolean;
  can_edit: boolean;
  /** Titles of the unfinished tasks this one waits for. */
  blocked_by?: string[];
  /** Set for a recurring task. */
  repeat?: { every: number; unit: "day" | "week" | "month" | "year" } | null;
}

/** The server lists at most this many. */
export const MAX_TASKS = 500;

/** Open tasks (or all of them), across every map or only one team's. */
export function useTasks(includeDone: boolean, teamId: string | null = null) {
  const query = new URLSearchParams();
  if (includeDone) query.set("include_done", "true");
  if (teamId) query.set("team_id", teamId);
  return useQuery({
    queryKey: ["tasks", includeDone, teamId],
    queryFn: () => api<TaskItem[]>(`/tasks${query.size ? `?${query}` : ""}`),
  });
}

type TaskRef = { sheet_id: string; topic_id: string };

/** Change a task from a list: it shows at once, and the server's answer settles it. */
function usePatchTask<T extends TaskRef>(
  body: (t: T) => Record<string, unknown>,
  change: (t: T, x: TaskItem) => Partial<TaskItem>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (t: T) =>
      api<{ revision: number }>(`/tasks/${t.sheet_id}/${encodeURIComponent(t.topic_id)}`, {
        method: "PATCH",
        body: json(body(t)),
      }),
    onMutate: async (t) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const before = qc.getQueriesData<TaskItem[]>({ queryKey: ["tasks"] });
      qc.setQueriesData<TaskItem[]>({ queryKey: ["tasks"] }, (list) =>
        list?.map((x) =>
          x.sheet_id === t.sheet_id && x.topic_id === t.topic_id ? { ...x, ...change(t, x) } : x,
        ),
      );
      return { before };
    },
    onError: (_e, _t, ctx) => ctx?.before.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

export const useSetTaskDone = () =>
  usePatchTask(
    (t: TaskRef & { done: boolean }) => ({ done: t.done }),
    (t, x) => ({ done: t.done, progress: t.done ? 100 : x.progress }),
  );

/** Move a task to another day (its start date keeps its distance from the due date). */
export const useMoveTask = () =>
  usePatchTask(
    (t: TaskRef & { due: string }) => ({ due: t.due }),
    (t) => ({ due: t.due }),
  );

/** Hand a task to someone ("" for nobody). */
export const useAssignTask = () =>
  usePatchTask(
    (t: TaskRef & { assignee: string }) => ({ assignee: t.assignee }),
    (t) => ({ assignee: t.assignee || null }),
  );

export type TaskGroup = "overdue" | "today" | "week" | "later" | "undated" | "done";

const DAY = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD for a local date. */
export function isoDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Which heading a task goes under, judged by its due date against `today`. */
export function taskGroup(t: Pick<TaskItem, "due" | "done">, today: Date): TaskGroup {
  if (t.done) return "done";
  if (!t.due) return "undated";
  const now = isoDay(today);
  if (t.due < now) return "overdue";
  if (t.due === now) return "today";
  if (t.due <= isoDay(new Date(today.getTime() + 7 * DAY))) return "week";
  return "later";
}
