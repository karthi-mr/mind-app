/** Task board: topics with task details, sorted into To do / Doing / Done by progress. */
import type { Draft } from "immer";
import { setTask } from "@/store/contentOps";
import { blockersOf } from "@/store/taskLinks";
import { addChild, newTopicId } from "@/store/topicOps";
import type { SheetContent, TaskInfo } from "@/types/sheet";
import { topicsInOrder } from "./search";

export type BoardColumn = "todo" | "doing" | "done";

export const BOARD_COLUMNS: { id: BoardColumn; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "doing", label: "Doing" },
  { id: "done", label: "Done" },
];

export interface BoardCard {
  id: string;
  title: string;
  /** Title of the parent topic, for context. */
  parent: string | null;
  due: string | null;
  assignee: string | null;
  progress: number;
  /** Titles of the unfinished tasks it waits for. */
  waiting: string[];
  column: BoardColumn;
}

export function columnOf(task: TaskInfo): BoardColumn {
  if (task.done || (task.progress ?? 0) >= 100) return "done";
  return (task.progress ?? 0) > 0 ? "doing" : "todo";
}

export function boardCards(sheet: SheetContent): BoardCard[] {
  const out: BoardCard[] = [];
  for (const id of topicsInOrder(sheet)) {
    const t = sheet.topics[id];
    if (!t?.task) continue;
    const parent = t.parentId ? sheet.topics[t.parentId] : undefined;
    out.push({
      id,
      title: t.title || "Untitled",
      parent: parent ? parent.title || "Untitled" : null,
      due: t.task.due ?? null,
      assignee: t.task.assignee ?? null,
      progress: t.task.done ? 100 : (t.task.progress ?? 0),
      waiting: t.task.done
        ? []
        : blockersOf(sheet, id).map((b) => sheet.topics[b]?.title || "Untitled"),
      column: columnOf(t.task),
    });
  }
  return out;
}

/** Move a card to a column: To do is 0%, Doing keeps its progress (or 50%), Done is 100%. */
export function moveToColumn(s: Draft<SheetContent> | SheetContent, id: string, to: BoardColumn) {
  const task = s.topics[id]?.task;
  if (!task || columnOf(task) === to) return;
  if (to === "done") setTask(s, id, { done: true });
  else if (to === "todo") setTask(s, id, { done: false, progress: 0 });
  else {
    const p = task.progress ?? 0;
    setTask(s, id, { done: false, progress: p > 0 && p < 100 ? p : 50 });
  }
}

/** A new task topic under `parentId` (the central topic by default); returns its id. */
export function addBoardTask(
  s: Draft<SheetContent> | SheetContent,
  title: string,
  parentId = s.rootTopicId,
  id = newTopicId(),
): string {
  addChild(s, parentId, id, title);
  setTask(s, id, { done: false, progress: 0 });
  return id;
}
