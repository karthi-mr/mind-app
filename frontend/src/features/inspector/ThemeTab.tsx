import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_LAYOUT_OPTIONS } from "@/layout/types";
import { useUiStore } from "@/store/uiStore";
import { activeTheme } from "@/themes/resolve";
import { THEME_FAMILIES, themeById, type ThemeCategory, type ThemeDef } from "@/themes/themes";
import type { SheetContent, ThemeOverrides } from "@/types/sheet";
import { edit, useSelectionInfo } from "./inspectorState";
import { ColorField, Empty, Section, Segmented, SmallButton } from "./shared";

function setOverride<K extends keyof ThemeOverrides>(
  label: string,
  key: K,
  value: ThemeOverrides[K] | undefined,
  coalesce?: string,
) {
  edit(
    label,
    (d) => {
      if (value === undefined) delete d.theme.overrides[key];
      else d.theme.overrides[key] = value;
    },
    coalesce,
  );
}

function Swatch({ theme }: { theme: ThemeDef }) {
  return (
    <span
      aria-hidden
      className="flex h-9 items-center justify-center gap-0.5 rounded-md border border-black/10"
      style={{ background: theme.background }}
    >
      <span className="h-3.5 w-5 rounded-sm" style={{ background: theme.levels[0].fill }} />
      {theme.palette.slice(0, 4).map((c) => (
        <span key={c} className="h-2 w-2 rounded-full" style={{ background: c }} />
      ))}
    </span>
  );
}

interface PickerProps {
  chosenFamily: string;
  previewMode: ThemeDef["mode"];
  onPick: (family: string) => void;
}

const CATEGORIES: { id: ThemeCategory | "all"; label: string; hint: string }[] = [
  { id: "all", label: "All", hint: "Every theme" },
  { id: "classic", label: "Classic", hint: "Tinted topics on a light or dark canvas" },
  { id: "pastel", label: "Pastel", hint: "Soft colours and rounded topics" },
  { id: "bold", label: "Bold", hint: "Main topics filled with solid colour" },
  { id: "outline", label: "Outline", hint: "Outlined central and main topics" },
  { id: "minimal", label: "Minimal", hint: "Muted colours, thin lines, few frames" },
  { id: "duotone", label: "Duotone", hint: "One colour for the centre, another for main topics" },
  { id: "nature", label: "Nature", hint: "Earthy colours, organic shapes, tapered branches" },
  { id: "retro", label: "Retro", hint: "Vintage colours on cream paper, ruled lines, old type" },
  { id: "vivid", label: "Vivid", hint: "Saturated colours, thick outlines, rainbow branches" },
  {
    id: "contrast",
    label: "Contrast",
    hint: "Black and white canvas, deep colours, thick borders",
  },
  { id: "geometric", label: "Geometric", hint: "Diamond centre, square topics, straight lines" },
];

/** The theme grid, in its own scrolling box, with collection filters and a name search. */
function ThemePicker({ chosenFamily, previewMode, onPick }: PickerProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ThemeCategory | "all">("all");
  const boxRef = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();
  const families = THEME_FAMILIES.filter(
    (f) =>
      (category === "all" || f.category === category) && (!q || f.name.toLowerCase().includes(q)),
  );

  // Show the map's current theme when the tab opens, wherever it is in the list.
  useEffect(() => {
    const box = boxRef.current;
    const active = box?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (box && active) box.scrollTop = active.offsetTop - box.offsetTop - 8;
  }, []);

  return (
    <>
      <div className="mb-2 flex items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${THEME_FAMILIES.length} themes`}
          aria-label="Search themes"
          className="input py-1.5 text-sm"
        />
      </div>
      <div role="group" aria-label="Theme collections" className="mb-2 flex flex-wrap gap-1">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            title={c.hint}
            aria-pressed={category === c.id}
            onClick={() => {
              setCategory(c.id);
              if (boxRef.current) boxRef.current.scrollTop = 0;
            }}
            className={clsx(
              "rounded-full border px-2.5 py-0.5 text-xs",
              category === c.id
                ? "border-slate-400 bg-slate-100 font-medium text-slate-900 dark:border-slate-500 dark:bg-slate-800 dark:text-white"
                : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div
        ref={boxRef}
        className="mf-scroll relative max-h-[22rem] overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700"
      >
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-2">
          {families.map((f) => {
            const preview = themeById(`${f.family}-${previewMode}`);
            const active = chosenFamily === f.family;
            return (
              <button
                key={f.family}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={f.name}
                onClick={() => onPick(f.family)}
                className={clsx(
                  "rounded-lg border p-1.5 text-left text-xs",
                  active
                    ? "border-slate-400 ring-1 ring-slate-400"
                    : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800",
                )}
              >
                <Swatch theme={preview} />
                <span className="mt-1 block truncate font-medium">{f.name}</span>
              </button>
            );
          })}
        </div>
        {families.length === 0 && (
          <p className="py-6 text-center text-xs text-slate-500">
            {q ? `No theme called “${query}” here.` : "No themes here."}
          </p>
        )}
      </div>
    </>
  );
}

export function ThemeTab() {
  const { sheet } = useSelectionInfo();
  const appMode = useUiStore((s) => s.colorMode);
  if (!sheet) return <Empty>No sheet open.</Empty>;
  const o = sheet.theme.overrides;
  const chosen = themeById(sheet.theme.id);
  const shown = activeTheme(sheet, appMode);
  const d = DEFAULT_LAYOUT_OPTIONS;

  return (
    <>
      <Section id="theme-pick" title="Theme">
        <ThemePicker
          chosenFamily={chosen.family}
          previewMode={shown.mode}
          onPick={(family) =>
            edit("Change theme", (dr: SheetContent) => {
              dr.theme.id = `${family}-${chosen.mode}`;
            })
          }
        />
        <div className="mt-3">
          <Segmented
            label="Canvas mode"
            value={o.mode ?? "auto"}
            options={[
              { id: "auto", label: "Match app" },
              { id: "light", label: "Light" },
              { id: "dark", label: "Dark" },
            ]}
            onChange={(mode) =>
              setOverride("Canvas mode", "mode", mode === "auto" ? undefined : mode)
            }
          />
        </div>
      </Section>
      <Section id="theme-colours" title="Colours">
        <label className="mb-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={o.rainbow ?? shown.rainbow}
            onChange={(e) =>
              setOverride(
                "Rainbow branches",
                "rainbow",
                e.target.checked === shown.rainbow ? undefined : e.target.checked,
              )
            }
          />
          Rainbow branches (a colour per main topic)
        </label>
        <ColorField
          label="Background"
          value={o.background}
          fallback={shown.background}
          onChange={(c) => setOverride("Background", "background", c, "theme-bg")}
          onReset={() => setOverride("Background", "background", undefined)}
        />
        <div className="mt-2.5">
          <Segmented
            label="Background pattern"
            value={o.pattern ?? shown.pattern}
            options={[
              { id: "dots", label: "Dots" },
              { id: "grid", label: "Grid" },
              { id: "lines", label: "Lines" },
              { id: "cross", label: "Cross" },
              { id: "none", label: "None" },
            ]}
            onChange={(p) => setOverride("Pattern", "pattern", p === shown.pattern ? undefined : p)}
          />
        </div>
      </Section>
      <Section id="theme-spacing" title="Spacing">
        <label className="mb-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(o.compact)}
            onChange={(e) =>
              setOverride("Compact layout", "compact", e.target.checked || undefined)
            }
          />
          Compact layout
        </label>
        {(
          [
            ["siblingGap", "Sibling gap", 2, 80, d.siblingGap],
            ["levelGap", "Level gap", 10, 160, d.levelGap],
          ] as const
        ).map(([key, label, min, max, def]) => (
          <div key={key} className="mb-2 flex items-center gap-2">
            <label
              htmlFor={`mf-${key}`}
              className="w-24 text-sm text-slate-600 dark:text-slate-300"
            >
              {label}
            </label>
            <input
              id={`mf-${key}`}
              type="range"
              min={min}
              max={max}
              value={o[key] ?? def}
              onChange={(e) => setOverride(label, key, Number(e.target.value), `theme-${key}`)}
              className="flex-1 accent-brand-500"
            />
            <span className="w-8 text-right text-xs tabular-nums text-slate-500">
              {o[key] ?? def}
            </span>
          </div>
        ))}
        {(o.siblingGap !== undefined || o.levelGap !== undefined) && (
          <SmallButton
            onClick={() =>
              edit("Reset spacing", (dr) => {
                delete dr.theme.overrides.siblingGap;
                delete dr.theme.overrides.levelGap;
              })
            }
          >
            Reset spacing
          </SmallButton>
        )}
      </Section>
    </>
  );
}
