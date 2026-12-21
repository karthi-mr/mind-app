import clsx from "clsx";
import { DEFAULT_LAYOUT_OPTIONS } from "@/layout/types";
import { useUiStore } from "@/store/uiStore";
import { activeTheme } from "@/themes/resolve";
import { THEME_FAMILIES, themeById, type ThemeDef } from "@/themes/themes";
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
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-2">
          {THEME_FAMILIES.map((f) => {
            const preview = themeById(`${f.family}-${shown.mode}`);
            const active = chosen.family === f.family;
            return (
              <button
                key={f.family}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={f.name}
                onClick={() =>
                  edit("Change theme", (dr: SheetContent) => {
                    dr.theme.id = `${f.family}-${chosen.mode}`;
                  })
                }
                className={clsx(
                  "rounded-lg border p-1.5 text-left text-xs",
                  active
                    ? "border-slate-400 ring-1 ring-slate-400"
                    : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800",
                )}
              >
                <Swatch theme={preview} />
                <span className="mt-1 block font-medium">{f.name}</span>
              </button>
            );
          })}
        </div>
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
