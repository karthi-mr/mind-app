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
  /** Set for a recurring task. */
  /** Titles of the unfinished tasks this one waits for. */
  blocked_by?: string[];
  repeat?: { every: number; unit: "day" | "week" | "month" | "year" } | null;
}

export const tasksKey = (includeDone: boolean) => ["tasks", includeDone] as const;

export function useTasks(includeDone: boolean) {
  return useQuery({
    queryKey: tasksKey(includeDone),
    queryFn: () => api<TaskItem[]>(`/tasks${includeDone ? "?include_done=true" : ""}`),
  });
}

export function useSetTaskDone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (t: { sheet_id: string; topic_id: string; done: boolean }) =>
      api<{ revision: number }>(`/tasks/${t.sheet_id}/${encodeURIComponent(t.topic_id)}`, {
        method: "PATCH",
        body: json({ done: t.done }),
      }),
    // Tick it in the list straight away; the server's answer settles it.
    onMutate: async (t) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const before = qc.getQueriesData<TaskItem[]>({ queryKey: ["tasks"] });
      qc.setQueriesData<TaskItem[]>({ queryKey: ["tasks"] }, (list) =>
        list?.map((x) =>
          x.sheet_id === t.sheet_id && x.topic_id === t.topic_id
            ? { ...x, done: t.done, progress: t.done ? 100 : x.progress }
            : x,
        ),
      );
      return { before };
    },
    onError: (_e, _t, ctx) => ctx?.before.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

/** Move a task to another day (its start date keeps its distance from the due date). */
export function useMoveTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (t: { sheet_id: string; topic_id: string; due: string }) =>
      api<{ revision: number }>(`/tasks/${t.sheet_id}/${encodeURIComponent(t.topic_id)}`, {
        method: "PATCH",
        body: json({ due: t.due }),
      }),
    onMutate: async (t) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const before = qc.getQueriesData<TaskItem[]>({ queryKey: ["tasks"] });
      qc.setQueriesData<TaskItem[]>({ queryKey: ["tasks"] }, (list) =>
        list?.map((x) =>
          x.sheet_id === t.sheet_id && x.topic_id === t.topic_id ? { ...x, due: t.due } : x,
        ),
      );
      return { before };
    },
    onError: (_e, _t, ctx) => ctx?.before.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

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
