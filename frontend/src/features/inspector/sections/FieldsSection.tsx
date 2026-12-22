import { Settings2 } from "lucide-react";
import { useState } from "react";
import { FieldInput } from "@/features/fields/FieldInput";
import { FieldsDialog } from "@/features/fields/FieldsDialog";
import { fieldsOf, fieldTotals, formatFieldValue } from "@/store/fieldOps";
import type { SheetContent, Topic } from "@/types/sheet";
import { fieldClass, labelClass } from "../inspectorState";
import { Section, SmallButton } from "../shared";

export function FieldsSection({ sheet, topic }: { sheet: SheetContent; topic: Topic }) {
  const [open, setOpen] = useState(false);
  const fields = fieldsOf(sheet);
  return (
    <Section id="fields" title="Fields">
      <div className="space-y-2.5">
        {fields.map((f) => {
          const id = `mf-field-${f.id}`;
          const total =
            f.kind === "number" && f.total && topic.children.length > 0
              ? fieldTotals(sheet, f.id).get(topic.id)
              : undefined;
          return (
            <div key={f.id} className={f.kind === "checkbox" ? "flex items-center gap-2" : ""}>
              <label
                htmlFor={id}
                className={f.kind === "checkbox" ? "order-2 text-sm" : labelClass}
              >
                {f.name}
                {f.kind === "number" && f.unit ? ` (${f.unit})` : ""}
              </label>
              <FieldInput id={id} topic={topic} field={f} className={fieldClass} />
              {total !== undefined && (
                <p className="mt-1 text-xs text-slate-500">
                  With its subtopics: {formatFieldValue(f, total)}
                </p>
              )}
            </div>
          );
        })}
        <SmallButton onClick={() => setOpen(true)}>
          <Settings2 className="h-3.5 w-3.5" /> {fields.length ? "Edit fields…" : "Add a field…"}
        </SmallButton>
      </div>
      <FieldsDialog open={open} onOpenChange={setOpen} />
    </Section>
  );
}
