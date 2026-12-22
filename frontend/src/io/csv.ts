/** CSV of a sheet as a table: one row per topic, its title in the column for its level. */
import { fieldsOf } from "@/store/fieldOps";
import { waitsFor } from "@/store/taskLinks";
import type { SheetContent, Topic } from "@/types/sheet";

/** Cells that start like a formula are prefixed so spreadsheets show them as text. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function walkSheet(sheet: SheetContent): { depth: number; topic: Topic }[] {
  const out: { depth: number; topic: Topic }[] = [];
  const starts = [sheet.rootTopicId, ...sheet.floatingTopicIds];
  starts.forEach((start, n) => {
    const stack: [number, string][] = [[n === 0 ? 0 : 1, start]];
    while (stack.length) {
      const [depth, id] = stack.pop()!;
      const topic = sheet.topics[id];
      if (!topic) continue;
      out.push({ depth, topic });
      for (let i = topic.children.length - 1; i >= 0; i--)
        stack.push([depth + 1, topic.children[i]!]);
    }
  });
  return out;
}

export function sheetToCsv(sheet: SheetContent): string {
  const rows = walkSheet(sheet);
  const levels = Math.max(1, ...rows.map((r) => r.depth + 1));
  const fields = fieldsOf(sheet);
  const header = [
    ...Array.from({ length: levels }, (_, i) => `Level ${i + 1}`),
    "Notes",
    "Labels",
    "Markers",
    "Start",
    "Due",
    "Progress",
    "Done",
    "Waiting for",
    ...fields.map((f) => f.name),
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const { depth, topic } of rows) {
    const cells = Array.from({ length: levels }, (_, i) => (i === depth ? topic.title : ""));
    const task = topic.task;
    cells.push(
      topic.notes?.text ?? "",
      topic.labels.join("; "),
      topic.markers.join("; "),
      task?.start ?? "",
      task?.due ?? "",
      task?.progress != null ? String(task.progress) : "",
      task ? (task.done ? "yes" : "no") : "",
      waitsFor(sheet, topic.id)
        .map((id) => sheet.topics[id]?.title ?? "")
        .join("; "),
      ...fields.map((f) => {
        const value = topic.fields?.[f.id];
        return value === undefined ? "" : value === true ? "yes" : String(value);
      }),
    );
    lines.push(cells.map(csvCell).join(","));
  }
  // A byte-order mark so spreadsheet apps read the file as UTF-8.
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}
