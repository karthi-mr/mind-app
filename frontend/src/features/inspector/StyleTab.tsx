import clsx from "clsx";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ClipboardPaste,
  Copy,
  Eraser,
  Italic,
  Paintbrush,
  RotateCcw,
} from "lucide-react";
import { copyStyle, pasteStyle, resetStyle } from "@/features/editor/commands";
import { setStyle } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";
import type { DashStyle, LineStyle, TopicShape, TopicStyle } from "@/types/sheet";
import { edit, fieldClass, labelClass, useSelectionInfo } from "./inspectorState";
import { ColorField, Empty, NumberField, Section, Segmented, SmallButton } from "./shared";

const SHAPES: { id: TopicShape; label: string }[] = [
  { id: "rect", label: "Rectangle" },
  { id: "rounded", label: "Rounded" },
  { id: "capsule", label: "Capsule" },
  { id: "ellipse", label: "Ellipse" },
  { id: "diamond", label: "Diamond" },
  { id: "underline", label: "Underline" },
  { id: "none", label: "None" },
];

const DASHES: { id: DashStyle; label: string }[] = [
  { id: "solid", label: "Solid" },
  { id: "dashed", label: "Dashed" },
  { id: "dotted", label: "Dotted" },
];

const LINES: { id: LineStyle; label: string }[] = [
  { id: "curved", label: "Curved" },
  { id: "straight", label: "Straight" },
  { id: "elbow", label: "Elbow" },
  { id: "tapered", label: "Tapered" },
];

const FONTS: { id: string; label: string }[] = [
  { id: "", label: "Theme font" },
  { id: "Inter, system-ui, sans-serif", label: "Sans serif" },
  { id: 'Georgia, "Times New Roman", serif', label: "Serif" },
  { id: '"JetBrains Mono", ui-monospace, Menlo, monospace', label: "Monospace" },
  { id: '"Comic Neue", "Segoe Print", "Bradley Hand", cursive', label: "Handwritten" },
];

type ColorKey = "fill" | "color" | "borderColor";

const COLOR_FIELDS: { key: ColorKey; label: string }[] = [
  { key: "fill", label: "Fill" },
  { key: "color", label: "Text" },
  { key: "borderColor", label: "Border" },
];

const SWATCHES = ["#ffffff", "#fde68a", "#bbf7d0", "#bfdbfe", "#fbcfe8", "#fb5a11", "#1e293b"];

export function StyleTab() {
  const { sheet, ids } = useSelectionInfo();
  if (!sheet || ids.length === 0) return <Empty>Select one or more topics to style them.</Empty>;
  const first = sheet.topics[ids[0] as string]?.style ?? {};
  const key = ids.join(",");
  const apply = (label: string, patch: Partial<TopicStyle>, coalesce?: string) =>
    edit(label, (d) => setStyle(d, ids, patch), coalesce && `${coalesce}:${key}`);

  return (
    <>
      <PainterBar />
      <Section id="style-shape" title="Shape">
        <Segmented
          label="Shape"
          options={SHAPES}
          value={first.shape}
          onChange={(shape) => apply("Shape", { shape })}
        />
        {first.shape && (
          <SmallButton className="mt-2" onClick={() => apply("Shape", { shape: undefined })}>
            Use theme shape
          </SmallButton>
        )}
      </Section>
      <Section id="style-box" title={ids.length > 1 ? `Colours (${ids.length} topics)` : "Colours"}>
        <div className="space-y-2.5">
          {COLOR_FIELDS.map(({ key: k, label }) => (
            <div key={k} className="flex items-center gap-2">
              <span className="w-14 text-sm text-slate-600 dark:text-slate-300">{label}</span>
              <input
                type="color"
                aria-label={`${label} colour`}
                value={first[k] ?? "#ffffff"}
                onChange={(e) => apply(`${label} colour`, { [k]: e.target.value }, `style-${k}`)}
                className="h-7 w-9 cursor-pointer rounded-sm border border-slate-300 bg-transparent p-0.5 dark:border-slate-700"
              />
              <div className="flex gap-1">
                {SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`${label} ${c}`}
                    title={c}
                    onClick={() => apply(`${label} colour`, { [k]: c })}
                    className="h-5 w-5 rounded-full border border-slate-300 dark:border-slate-600"
                    style={{ background: c }}
                  />
                ))}
              </div>
              <SmallButton
                className="ml-auto"
                aria-label={`Reset ${label.toLowerCase()} colour`}
                title="Use theme colour"
                disabled={first[k] === undefined}
                onClick={() => apply(`Reset ${label.toLowerCase()}`, { [k]: undefined })}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </SmallButton>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <label
              htmlFor="mf-border-width"
              className="w-14 text-sm text-slate-600 dark:text-slate-300"
            >
              Border
            </label>
            <input
              id="mf-border-width"
              type="range"
              min={0}
              max={6}
              step={0.5}
              value={first.borderWidth ?? 1.5}
              onChange={(e) =>
                apply("Border width", { borderWidth: Number(e.target.value) }, "style-bw")
              }
              className="flex-1 accent-brand-500"
              aria-label="Border width"
            />
            <span className="w-8 text-right text-xs tabular-nums text-slate-500">
              {first.borderWidth ?? "auto"}
            </span>
          </div>
          <Segmented
            label="Border dash"
            options={DASHES}
            value={first.borderDash ?? "solid"}
            onChange={(d) => apply("Border dash", { borderDash: d === "solid" ? undefined : d })}
          />
        </div>
      </Section>
      <Section id="style-text" title="Text">
        <div className="flex items-end gap-2">
          <div className="w-24">
            <label htmlFor="mf-font-size" className={labelClass}>
              Size
            </label>
            <NumberField
              id="mf-font-size"
              min={6}
              max={120}
              placeholder="Auto"
              value={first.fontSize}
              onCommit={(fontSize) => apply("Font size", { fontSize })}
            />
          </div>
          <div className="flex gap-1" role="group" aria-label="Text style">
            <ToggleIcon
              label="Bold"
              pressed={(first.fontWeight ?? 0) >= 600}
              onClick={() =>
                apply("Bold", { fontWeight: (first.fontWeight ?? 0) >= 600 ? 400 : 700 })
              }
            >
              <Bold className="h-4 w-4" />
            </ToggleIcon>
            <ToggleIcon
              label="Italic"
              pressed={Boolean(first.italic)}
              onClick={() => apply("Italic", { italic: first.italic ? undefined : true })}
            >
              <Italic className="h-4 w-4" />
            </ToggleIcon>
          </div>
          <div className="flex gap-1" role="radiogroup" aria-label="Text alignment">
            {(
              [
                ["left", AlignLeft],
                ["center", AlignCenter],
                ["right", AlignRight],
              ] as const
            ).map(([align, Icon]) => (
              <ToggleIcon
                key={align}
                label={`Align ${align}`}
                radio
                pressed={(first.textAlign ?? "center") === align}
                onClick={() =>
                  apply("Align text", { textAlign: align === "center" ? undefined : align })
                }
              >
                <Icon className="h-4 w-4" />
              </ToggleIcon>
            ))}
          </div>
        </div>
        <div className="mt-3">
          <label htmlFor="mf-wrap" className={labelClass}>
            Wrap width (px)
          </label>
          <NumberField
            id="mf-wrap"
            min={20}
            max={2000}
            placeholder="Auto"
            value={first.width}
            onCommit={(width) => apply("Wrap width", { width })}
            className="w-32"
          />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label>
            <span className={labelClass}>Font</span>
            <select
              className={fieldClass}
              aria-label="Font"
              value={first.fontFamily ?? ""}
              onChange={(e) => apply("Font", { fontFamily: e.target.value || undefined })}
            >
              {FONTS.map((f) => (
                <option key={f.label} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <div>
            <label htmlFor="mf-padding" className={labelClass}>
              Padding (px)
            </label>
            <NumberField
              id="mf-padding"
              min={0}
              max={100}
              placeholder="Auto"
              value={first.padding}
              onCommit={(padding) => apply("Padding", { padding })}
            />
          </div>
        </div>
      </Section>
      <Section id="style-line" title="Branch line">
        <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
          The lines from this topic to its subtopics.
        </p>
        <Segmented
          label="Line style"
          options={LINES}
          value={first.lineStyle}
          onChange={(lineStyle) => apply("Line style", { lineStyle })}
        />
        <div className="mt-2.5 space-y-2">
          <ColorField
            label="Line"
            value={first.lineColor}
            fallback="#94a3b8"
            onChange={(lineColor) => apply("Line colour", { lineColor }, "style-lc")}
            onReset={() => apply("Line colour", { lineColor: undefined })}
          />
          <div className="flex items-center gap-2">
            <label
              htmlFor="mf-line-width"
              className="w-20 text-sm text-slate-600 dark:text-slate-300"
            >
              Width
            </label>
            <input
              id="mf-line-width"
              type="range"
              min={0.5}
              max={8}
              step={0.5}
              value={first.lineWidth ?? 1.5}
              onChange={(e) =>
                apply("Line width", { lineWidth: Number(e.target.value) }, "style-lw")
              }
              className="flex-1 accent-brand-500"
              aria-label="Line width"
            />
            <span className="w-8 text-right text-xs tabular-nums text-slate-500">
              {first.lineWidth ?? "auto"}
            </span>
          </div>
          {(first.lineStyle || first.lineWidth !== undefined) && (
            <SmallButton
              onClick={() => apply("Line style", { lineStyle: undefined, lineWidth: undefined })}
            >
              Use theme line
            </SmallButton>
          )}
        </div>
      </Section>
    </>
  );
}

function ToggleIcon({
  label,
  pressed,
  onClick,
  radio,
  children,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  radio?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...(radio ? { role: "radio", "aria-checked": pressed } : { "aria-pressed": pressed })}
      onClick={onClick}
      className={clsx(
        "rounded-md border p-1.5",
        pressed
          ? "border-slate-400 bg-slate-100 font-medium text-slate-900 dark:border-slate-500 dark:bg-slate-800 dark:text-white"
          : "border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800",
      )}
    >
      {children}
    </button>
  );
}

/** Format painter, copy/paste style and reset, for the selected topic(s). */
function PainterBar() {
  const painter = useUiStore((s) => s.painter);
  const copied = useUiStore((s) => s.copiedStyle);
  const selection = useDocStore((s) => s.selection);
  const sheet = useDocStore((s) => s.sheet);
  const source = selection.length === 1 ? sheet?.topics[selection[0] as string] : undefined;
  return (
    <div className="flex flex-wrap gap-1.5 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
      <SmallButton
        aria-pressed={painter !== null}
        title="Click, then click the topics to restyle (Shift-click to keep painting; Esc stops)"
        disabled={!source && !painter}
        className={
          painter
            ? "border-slate-400 bg-slate-100 font-medium text-slate-900 dark:border-slate-500 dark:bg-slate-800 dark:text-white"
            : undefined
        }
        onClick={() =>
          useUiStore
            .getState()
            .setPainter(
              painter || !source ? null : { style: structuredClone(source.style), sticky: false },
            )
        }
      >
        <Paintbrush className="mr-1 inline h-3.5 w-3.5" />
        {painter ? "Painting…" : "Format painter"}
      </SmallButton>
      <SmallButton title="Copy style (Mod+Alt+C)" disabled={!source} onClick={() => copyStyle()}>
        <Copy className="mr-1 inline h-3.5 w-3.5" />
        Copy
      </SmallButton>
      <SmallButton title="Paste style (Mod+Alt+V)" disabled={!copied} onClick={() => pasteStyle()}>
        <ClipboardPaste className="mr-1 inline h-3.5 w-3.5" />
        Paste
      </SmallButton>
      <SmallButton title="Reset style (Mod+Alt+R)" onClick={() => resetStyle()}>
        <Eraser className="mr-1 inline h-3.5 w-3.5" />
        Reset
      </SmallButton>
    </div>
  );
}
