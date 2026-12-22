/** Pick the app's accent colour: a row of round gradient swatches. */
import clsx from "clsx";
import { Check } from "lucide-react";
import { ACCENTS, swatchStyle } from "@/lib/accents";
import { useUiStore } from "@/store/uiStore";

export function AccentPicker() {
  const accent = useUiStore((s) => s.accent);
  const setAccent = useUiStore((s) => s.setAccent);
  return (
    <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-3">
      {ACCENTS.map((a) => {
        const on = a.id === accent;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setAccent(a.id)}
            className="flex w-16 flex-col items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            <span
              className={clsx(
                "flex h-10 w-10 items-center justify-center rounded-full text-white shadow-sm transition",
                on
                  ? "ring-2 ring-slate-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-slate-900"
                  : "hover:scale-110",
              )}
              style={swatchStyle(a)}
            >
              {on && <Check className="h-5 w-5" aria-hidden />}
            </span>
            {a.label}
          </button>
        );
      })}
    </div>
  );
}
