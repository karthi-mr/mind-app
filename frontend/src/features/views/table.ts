/** Rows of the table view: every topic, filtered by text and sorted by a column. */
import { fieldsOf, fieldTotals, formatFieldValue } from "@/store/fieldOps";
import type { FieldDef, SheetContent, Topic } from "@/types/sheet";
import { topicsInOrder } from "./search";

export type SortKey =
  "title" | "labels" | "start" | "due" | "assignee" | "progress" | FieldDef["id"];

export interface Sort {
  key: SortKey;
  descending: boolean;
}

export interface TableRow {
  topic: Topic;
  depth: number;
  parent: string | null;
}

function depths(sheet: SheetContent): Map<string, number> {
  const out = new Map<string, number>();
  for (const id of topicsInOrder(sheet)) {
    const parent = sheet.topics[id]?.parentId;
    out.set(id, parent ? (out.get(parent) ?? 0) + 1 : 0);
  }
  return out;
}

/** What a column sorts by; null (blank) always goes last. */
function sortValue(
  topic: Topic,
  key: SortKey,
  totals: Map<string, number> | null,
): string | number | null {
  const task = topic.task;
  switch (key) {
    case "title":
      return topic.title.toLowerCase() || null;
    case "labels":
      return topic.labels.join(", ").toLowerCase() || null;
    case "start":
      return task?.start ?? null;
    case "due":
      return task?.due ?? null;
    case "assignee":
      return task?.assignee?.toLowerCase() || null;
    case "progress":
      return task ? (task.done ? 100 : (task.progress ?? 0)) : null;
    default: {
      const value = totals ? totals.get(topic.id) : topic.fields?.[key];
      if (value === undefined || value === "") return null;
      if (typeof value === "boolean") return value ? 1 : null;
      return typeof value === "string" ? value.toLowerCase() : value;
    }
  }
}

function matches(topic: Topic, fields: FieldDef[], words: string[]): boolean {
  if (!words.length) return true;
  const text = [
    topic.title,
    ...topic.labels,
    topic.task?.assignee ?? "",
    topic.task?.start ?? "",
    topic.task?.due ?? "",
    ...fields.map((f) => formatFieldValue(f, topic.fields?.[f.id])),
  ]
    .join("\n")
    .toLowerCase();
  return words.every((w) => text.includes(w));
}

export function tableRows(
  sheet: SheetContent,
  query: string,
  sort: Sort | null,
  tasksOnly = false,
): TableRow[] {
  const fields = fieldsOf(sheet);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const depth = depths(sheet);
  const rows = topicsInOrder(sheet)
    .map((id) => sheet.topics[id] as Topic)
    .filter((t) => (!tasksOnly || t.task) && matches(t, fields, words))
    .map((topic) => ({
      topic,
      depth: depth.get(topic.id) ?? 0,
      parent: topic.parentId ? sheet.topics[topic.parentId]?.title || "Untitled" : null,
    }));
  if (!sort) return rows;
  const field = fields.find((f) => f.id === sort.key);
  const totals = field?.kind === "number" && field.total ? fieldTotals(sheet, field.id) : null;
  const values = new Map(rows.map((r) => [r.topic.id, sortValue(r.topic, sort.key, totals)]));
  const sign = sort.descending ? -1 : 1;
  return rows.sort((a, b) => {
    const x = values.get(a.topic.id) ?? null;
    const y = values.get(b.topic.id) ?? null;
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    if (typeof x === "number" && typeof y === "number") return (x - y) * sign;
    return String(x).localeCompare(String(y), undefined, { numeric: true }) * sign;
  });
}

/** The sum of a number field over the rows shown (each topic's own value once). */
export function columnSum(rows: TableRow[], fieldId: string): number | null {
  const numbers = rows
    .map((r) => r.topic.fields?.[fieldId])
    .filter((v): v is number => typeof v === "number");
  return numbers.length ? numbers.reduce((a, b) => a + b, 0) : null;
}
