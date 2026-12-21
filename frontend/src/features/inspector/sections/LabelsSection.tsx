import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { addLabel, allLabels, removeLabel } from "@/store/contentOps";
import type { SheetContent } from "@/types/sheet";
import { edit, fieldClass } from "../inspectorState";
import { Section } from "../shared";

export function LabelsSection({ sheet, ids }: { sheet: SheetContent; ids: string[] }) {
  const [text, setText] = useState("");
  const existing = useMemo(() => allLabels(sheet), [sheet]);
  // Labels shared by every selected topic.
  const first = sheet.topics[ids[0] as string]?.labels ?? [];
  const shared = first.filter((l) => ids.every((id) => sheet.topics[id]?.labels.includes(l)));
  const suggestions = existing.filter((l) => !shared.includes(l));

  const add = (value: string) => {
    for (const part of value.split(",")) {
      if (part.trim()) edit("Add label", (d) => addLabel(d, ids, part));
    }
    setText("");
  };

  return (
    <Section id="labels" title="Labels">
      {shared.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Labels on this topic">
          {shared.map((l) => (
            <li
              key={l}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2.5 pr-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {l}
              <button
                type="button"
                aria-label={`Remove label ${l}`}
                className="rounded-full p-0.5 hover:bg-slate-200 dark:hover:bg-slate-700"
                onClick={() => edit("Remove label", (d) => removeLabel(d, ids, l))}
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        aria-label="Add a label"
        placeholder="Add a label and press Enter"
        list="mf-label-suggestions"
        value={text}
        maxLength={100}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add(text);
          }
        }}
        onBlur={() => text.trim() && add(text)}
        className={fieldClass}
      />
      <datalist id="mf-label-suggestions">
        {suggestions.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      {suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1" aria-label="Labels used in this map">
          {suggestions.slice(0, 8).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => edit("Add label", (d) => addLabel(d, ids, l))}
              className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-xs text-slate-600 hover:border-brand-500 hover:text-brand-700 dark:border-slate-600 dark:text-slate-300"
            >
              + {l}
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}
