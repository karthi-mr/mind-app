import { useEffect, useMemo, useState } from "react";
import { renderEquationHtml } from "@/layout/equation";
import { setEquation } from "@/store/contentOps";
import type { Topic } from "@/types/sheet";
import { edit, fieldClass } from "../inspectorState";
import { Section } from "../shared";

const EXAMPLES = [
  "E = mc^2",
  "\\frac{a}{b}",
  "\\sum_{i=1}^{n} x_i",
  "\\sqrt{x^2 + y^2}",
  "\\int_0^1 f(x)\\,dx",
];

export function EquationSection({ topic }: { topic: Topic }) {
  const [text, setText] = useState(topic.equation ?? "");
  useEffect(() => setText(topic.equation ?? ""), [topic.equation, topic.id]);
  const preview = useMemo(() => (text.trim() ? renderEquationHtml(text) : null), [text]);

  const change = (value: string) => {
    setText(value);
    edit("Edit equation", (d) => setEquation(d, topic.id, value), `equation:${topic.id}`);
  };

  return (
    <Section id="equation" title="Equation (LaTeX)">
      <textarea
        aria-label="LaTeX equation"
        rows={2}
        spellCheck={false}
        placeholder="e.g. \frac{a}{b}"
        value={text}
        onChange={(e) => change(e.target.value)}
        className={`${fieldClass} font-mono`}
        maxLength={5000}
      />
      {preview?.error ? (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {preview.error}
        </p>
      ) : preview ? (
        <div
          className="mf-equation mt-2 overflow-x-auto rounded-md bg-slate-50 p-2 text-center dark:bg-slate-800/60"
          aria-label="Equation preview"
          // KaTeX output with trust disabled.
          dangerouslySetInnerHTML={{ __html: preview.html }}
        />
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => change(ex)}
              className="rounded-sm border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 hover:border-brand-500 dark:border-slate-700 dark:text-slate-300"
            >
              {ex}
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}
