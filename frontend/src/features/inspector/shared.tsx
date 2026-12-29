import clsx from "clsx";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useUiStore, type InspectorSection } from "@/store/uiStore";
import { fieldClass } from "./inspectorState";

interface SectionProps {
  /** A canvas-focusable section (InspectorSection) or any other unique id. */
  id: InspectorSection | "notes" | (string & {});
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

/** Each focus request is acted on once, so remounting sections never steals focus again. */
let handledFocus = 0;

/** A titled block that scrolls into view and takes focus when the canvas asks for it. */
export function Section({ id, title, children, action }: SectionProps) {
  const ref = useRef<HTMLElement>(null);
  const focus = useUiStore((s) => s.inspectorFocus);
  useEffect(() => {
    if (focus?.section !== id || !ref.current || focus.nonce === handledFocus) return;
    handledFocus = focus.nonce;
    ref.current.scrollIntoView?.({ block: "start", behavior: "smooth" });
    const target = ref.current.querySelector<HTMLElement>(
      "input:not([type=file]),textarea,select,[contenteditable=true],button",
    );
    target?.focus({ preventScroll: true });
  }, [focus, id]);
  const headingId = `mf-inspector-${id}`;
  return (
    <section
      ref={ref}
      aria-labelledby={headingId}
      className="border-b border-slate-200 px-4 py-3 dark:border-slate-800"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3
          id={headingId}
          className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
        >
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">{children}</p>
  );
}

export function SmallButton({
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={clsx(
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800",
        className,
      )}
      {...props}
    />
  );
}

interface NumberFieldProps {
  id: string;
  value: number | undefined;
  min: number;
  max: number;
  placeholder?: string;
  className?: string;
  /** Called with the clamped number, or undefined when cleared. */
  onCommit: (value: number | undefined) => void;
}

/** Number input that commits on Enter or blur, so typing "12" never applies "1" first. */
export function NumberField({
  id,
  value,
  min,
  max,
  placeholder,
  className,
  onCommit,
}: NumberFieldProps) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  useEffect(() => setText(value === undefined ? "" : String(value)), [value]);
  const commit = () => {
    if (text.trim() === "") return onCommit(undefined);
    const n = Number(text);
    if (!Number.isFinite(n)) return setText(value === undefined ? "" : String(value));
    const clamped = Math.min(max, Math.max(min, Math.round(n)));
    setText(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      placeholder={placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
      className={clsx(fieldClass, className)}
    />
  );
}

/** A colour input plus a reset-to-theme button. */
export function ColorField({
  label,
  value,
  fallback,
  onChange,
  onReset,
}: {
  label: string;
  value: string | undefined;
  fallback: string;
  onChange: (color: string) => void;
  onReset: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-20 text-sm text-slate-600 dark:text-slate-300">{label}</span>
      <input
        type="color"
        aria-label={`${label} colour`}
        value={value ?? fallback}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-9 cursor-pointer rounded-sm border border-slate-300 bg-transparent p-0.5 dark:border-slate-700"
      />
      <SmallButton
        aria-label={`Reset ${label.toLowerCase()} colour`}
        disabled={value === undefined}
        onClick={onReset}
      >
        Reset
      </SmallButton>
    </div>
  );
}

/** A row of mutually exclusive choices. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={clsx(
            "rounded-md border px-2 py-1 text-xs",
            value === o.id
              ? "border-slate-400 bg-slate-100 font-medium text-slate-900 dark:border-slate-500 dark:bg-slate-800 dark:text-white"
              : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
