/** One custom field value, editable: used by the inspector and the table view. */
import { useState } from "react";
import { edit } from "@/features/inspector/inspectorState";
import { parseNumber, setFieldValue } from "@/store/fieldOps";
import type { FieldDef, FieldValue, Topic } from "@/types/sheet";

interface Props {
  id?: string;
  topic: Topic;
  field: FieldDef;
  className: string;
  disabled?: boolean;
  /** For when there's no visible label (table cells). */
  label?: string;
}

/** Text that is saved on Enter or when leaving the box; Escape puts the old text back. */
export function CommitInput({
  value,
  onCommit,
  ...props
}: { value: string; onCommit: (text: string) => void } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onBlur" | "onKeyDown"
>) {
  // What's being typed; null shows what is saved, so there's never a second copy to go stale.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      {...props}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          setDraft(null);
        }
      }}
    />
  );
}

export function FieldInput({ id, topic, field, className, disabled, label }: Props) {
  const value = topic.fields?.[field.id];
  const save = (next: FieldValue | null) =>
    edit(`Change ${field.name}`, (d) => setFieldValue(d, topic.id, field.id, next));
  const common = { id, disabled, "aria-label": label };
  switch (field.kind) {
    case "checkbox":
      return (
        <input
          {...common}
          type="checkbox"
          className="h-4 w-4 accent-brand-500"
          checked={value === true}
          onChange={(e) => save(e.target.checked)}
        />
      );
    case "date":
      return (
        <input
          {...common}
          type="date"
          className={className}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => save(e.target.value || null)}
        />
      );
    case "choice": {
      const current = typeof value === "string" ? value : "";
      const options =
        current && !field.options.includes(current) ? [current, ...field.options] : field.options;
      return (
        <select
          {...common}
          className={className}
          value={current}
          onChange={(e) => save(e.target.value || null)}
        >
          <option value=""></option>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
    }
    case "number":
      return (
        <CommitInput
          {...common}
          inputMode="decimal"
          className={className}
          value={value === undefined ? "" : String(value)}
          onCommit={(text) => {
            const n = text.trim() ? parseNumber(text, field.unit) : null;
            if (n !== null || !text.trim()) save(n);
          }}
        />
      );
    default:
      return (
        <CommitInput
          {...common}
          className={className}
          maxLength={2000}
          value={value === undefined ? "" : String(value)}
          onCommit={(text) => save(text.trim() || null)}
        />
      );
  }
}
