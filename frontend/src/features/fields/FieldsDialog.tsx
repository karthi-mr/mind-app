/** Add, change and delete the open sheet's custom fields. */
import * as Dialog from "@radix-ui/react-dialog";
import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { edit } from "@/features/inspector/inspectorState";
import { useDocStore } from "@/store/documentStore";
import { addField, deleteField, FIELD_KINDS, MAX_FIELDS, updateField } from "@/store/fieldOps";
import type { FieldDef, FieldKind } from "@/types/sheet";
import { CommitInput } from "./FieldInput";

const splitOptions = (text: string) => text.split(",");

function FieldRow({ field }: { field: FieldDef }) {
  const change = (patch: Partial<FieldDef>) =>
    edit("Change field", (d) => updateField(d, field.id, patch));
  const kind = FIELD_KINDS.find((k) => k.id === field.kind)?.label ?? field.kind;
  return (
    <li className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="flex items-center gap-2">
        <CommitInput
          className="input"
          aria-label={`Name of ${field.name}`}
          maxLength={60}
          value={field.name}
          onCommit={(name) => change({ name })}
        />
        <span className="shrink-0 text-xs text-slate-500">{kind}</span>
        <button
          type="button"
          className="btn-ghost shrink-0 p-1.5"
          aria-label={`Delete ${field.name}`}
          title="Delete this field and its values"
          onClick={() => edit("Delete field", (d) => deleteField(d, field.id))}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      {field.kind === "choice" && (
        <label className="block text-xs">
          <span className="mb-1 block text-slate-600 dark:text-slate-300">
            Choices, separated by commas
          </span>
          <CommitInput
            className="input"
            value={field.options.join(", ")}
            onCommit={(text) => change({ options: splitOptions(text) })}
          />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={field.show}
            onChange={(e) => change({ show: e.target.checked })}
          />
          Show on the map
        </label>
        {field.kind === "number" && (
          <>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={field.total}
                onChange={(e) => change({ total: e.target.checked })}
              />
              Add up each branch
            </label>
            <label className="flex items-center gap-1.5">
              Unit
              <CommitInput
                className="input w-20 py-1"
                maxLength={12}
                placeholder="₹, h, kg"
                value={field.unit}
                onCommit={(unit) => change({ unit: unit.trim() })}
              />
            </label>
          </>
        )}
      </div>
    </li>
  );
}

export function FieldsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const fields = useDocStore((s) => (s.sheet ? s.sheet.fields : undefined)) ?? [];
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FieldKind>("text");
  const [options, setOptions] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    edit("Add field", (d) => {
      const id = addField(d, { name, kind });
      if (id && kind === "choice") updateField(d, id, { options: splitOptions(options) });
    });
    setName("");
    setOptions("");
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className="card fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(94vw,34rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6">
          <Dialog.Title className="text-lg font-semibold">Custom fields</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Every topic on this sheet can have a value for each field: a cost, a status, an owner.
          </Dialog.Description>
          {fields.length > 0 && (
            <ul className="mt-4 space-y-2" aria-label="Fields">
              {fields.map((f) => (
                <FieldRow key={f.id} field={f} />
              ))}
            </ul>
          )}
          {fields.length < MAX_FIELDS && (
            <form onSubmit={add} className="mt-4 space-y-2">
              <div className="flex gap-2">
                <input
                  className="input"
                  aria-label="New field name"
                  placeholder="New field, e.g. Cost"
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <select
                  className="input w-auto"
                  aria-label="New field type"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as FieldKind)}
                >
                  {FIELD_KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn-primary shrink-0" disabled={!name.trim()}>
                  <Plus className="h-4 w-4" /> Add
                </button>
              </div>
              {kind === "choice" && (
                <input
                  className="input"
                  aria-label="Choices for the new field"
                  placeholder="Choices, separated by commas"
                  value={options}
                  onChange={(e) => setOptions(e.target.value)}
                />
              )}
            </form>
          )}
          <div className="mt-6 flex justify-end">
            <Dialog.Close className="btn-ghost">Done</Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
