/** Custom fields: defining them, setting values, adding numbers up a branch, and showing them. */
import type { FieldDef, FieldKind, FieldValue, SheetContent, Topic } from "@/types/sheet";

export const MAX_FIELDS = 30;

export const FIELD_KINDS: { id: FieldKind; label: string }[] = [
  { id: "text", label: "Text" },
  { id: "number", label: "Number" },
  { id: "date", label: "Date" },
  { id: "choice", label: "Choice" },
  { id: "checkbox", label: "Checkbox" },
];

export const newFieldId = (): string =>
  `f_${crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => s + n.toString(36), "")}`;

export const fieldsOf = (s: SheetContent): FieldDef[] => s.fields ?? [];

export function addField(
  s: SheetContent,
  field: Pick<FieldDef, "name" | "kind"> & Partial<FieldDef>,
  id = newFieldId(),
): string | null {
  const name = field.name.trim().slice(0, 60);
  if (!name || fieldsOf(s).length >= MAX_FIELDS) return null;
  s.fields = [
    ...fieldsOf(s),
    { options: [], unit: "", total: field.kind === "number", show: true, ...field, id, name },
  ];
  return id;
}

export function updateField(
  s: SheetContent,
  id: string,
  patch: Partial<Omit<FieldDef, "id">>,
): void {
  const field = s.fields?.find((f) => f.id === id);
  if (!field) return;
  const { name, options, ...rest } = patch;
  Object.assign(field, rest);
  if (name?.trim()) field.name = name.trim().slice(0, 60);
  if (options) field.options = cleanOptions(options);
}

/** Trimmed, without blanks or repeats, within the server's limits. */
export function cleanOptions(options: string[]): string[] {
  const clean = options.map((o) => o.trim().slice(0, 100)).filter(Boolean);
  return [...new Set(clean)].slice(0, 50);
}

/** Delete a field and every value it had. */
export function deleteField(s: SheetContent, id: string): void {
  s.fields = fieldsOf(s).filter((f) => f.id !== id);
  for (const t of Object.values(s.topics)) {
    if (t.fields && id in t.fields) delete t.fields[id];
  }
}

/** Set a topic's value; null, an empty text and an unticked box clear it. */
export function setFieldValue(
  s: SheetContent,
  topicId: string,
  fieldId: string,
  value: FieldValue | null,
): void {
  const t = s.topics[topicId];
  if (!t) return;
  if (value === null || value === "" || value === false) {
    if (t.fields && fieldId in t.fields) delete t.fields[fieldId];
    return;
  }
  t.fields = { ...t.fields, [fieldId]: typeof value === "string" ? value.slice(0, 2000) : value };
}

/** A typed number, forgiving thousands separators and the unit; null when it isn't one. */
export function parseNumber(text: string, unit = ""): number | null {
  const bare = (unit ? text.replace(unit, "") : text).replace(/[\s,]/g, "");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(bare)) return null;
  const n = Number(bare);
  return Number.isFinite(n) ? n : null;
}

/** Each topic's own number plus everything under it; topics with none are left out. */
export function fieldTotals(s: SheetContent, fieldId: string): Map<string, number> {
  const order: string[] = [];
  const stack = Object.values(s.topics)
    .filter((t) => t.parentId === null)
    .map((t) => t.id);
  while (stack.length) {
    const id = stack.pop() as string;
    order.push(id);
    stack.push(...(s.topics[id]?.children ?? []));
  }
  const totals = new Map<string, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    const t = s.topics[order[i] as string];
    if (!t) continue;
    const own = t.fields?.[fieldId];
    let sum = typeof own === "number" ? own : 0;
    let any = typeof own === "number";
    for (const child of t.children) {
      const n = totals.get(child);
      if (n === undefined) continue;
      sum += n;
      any = true;
    }
    if (any) totals.set(t.id, sum);
  }
  return totals;
}

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

/** A value as people read it: "₹1,200", "3.5 h", "Yes". */
export function formatFieldValue(field: FieldDef, value: FieldValue | undefined | null): string {
  if (value === undefined || value === null || value === "") return "";
  if (field.kind === "checkbox") return value === true ? "Yes" : "No";
  if (field.kind === "number" && typeof value === "number") {
    const n = numberFormat.format(value);
    if (!field.unit) return n;
    // Currency signs go in front, units such as "h" or "kg" behind.
    return /^[^\p{L}\p{N}%]$/u.test(field.unit) ? `${field.unit}${n}` : `${n} ${field.unit}`;
  }
  if (field.kind === "date" && /^\d{4}-\d{2}-\d{2}$/.test(String(value)))
    return dateFormat.format(new Date(`${String(value)}T00:00:00Z`));
  return String(value);
}

/** The small "Cost: ₹1,200" tags drawn on each topic, by topic id. */
export function fieldChips(s: SheetContent): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const field of fieldsOf(s)) {
    if (!field.show) continue;
    const totals = field.kind === "number" && field.total ? fieldTotals(s, field.id) : null;
    for (const t of Object.values(s.topics)) {
      const own = t.fields?.[field.id];
      const value = totals ? totals.get(t.id) : own;
      const text = formatFieldValue(field, value);
      if (!text || (field.kind === "checkbox" && value !== true)) continue;
      const summed = totals !== null && value !== own;
      const chip =
        field.kind === "checkbox"
          ? `✓ ${field.name}`
          : `${field.name}${summed ? " total" : ""}: ${text.replace(/\s+/g, " ")}`;
      const short = chip.length > 60 ? `${chip.slice(0, 59)}…` : chip;
      const list = out.get(t.id);
      if (list) list.push(short);
      else out.set(t.id, [short]);
    }
  }
  return out;
}

/** The topic with its field tags added after its labels, for measuring and drawing. */
export function withChips(topic: Topic, chips: string[] | undefined): Topic {
  return chips?.length ? { ...topic, labels: [...topic.labels, ...chips] } : topic;
}
