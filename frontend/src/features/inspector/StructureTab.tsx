import clsx from "clsx";
import { effectiveVariant, STRUCTURE_CATALOG, variantsFor } from "@/layout/catalog";
import { setOffset } from "@/store/topicOps";
import type { StructureType } from "@/types/sheet";
import { edit, fieldClass, labelClass, useSelectionInfo } from "./inspectorState";
import { BacklinksSection, OverviewSection } from "./MapOverview";
import { Empty, Section, SmallButton } from "./shared";

function StructurePicker({
  label,
  type,
  variant,
  branch,
  onChange,
}: {
  label: string;
  type: StructureType;
  variant: string | null;
  branch: boolean;
  onChange: (type: StructureType, variant: string | null) => void;
}) {
  const variants = variantsFor(type, branch);
  const current = effectiveVariant(type, variant, branch);
  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1.5">
        {STRUCTURE_CATALOG.map((s) => (
          <button
            key={s.type}
            type="button"
            role="radio"
            aria-checked={type === s.type}
            title={s.hint}
            onClick={() => onChange(s.type, variantsFor(s.type, branch)[0]?.id ?? null)}
            className={clsx(
              "rounded-lg border px-2 py-1.5 text-left text-sm",
              type === s.type
                ? "border-slate-400 bg-slate-100 font-medium text-slate-900 dark:border-slate-500 dark:bg-slate-800 dark:text-white"
                : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      {variants.length > 1 && (
        <div role="radiogroup" aria-label={`${label} direction`} className="flex gap-1.5">
          {variants.map((v) => (
            <button
              key={v.id ?? "default"}
              type="button"
              role="radio"
              aria-checked={current === v.id}
              onClick={() => onChange(type, v.id)}
              className={clsx(
                "flex-1 rounded-md border px-2 py-1 text-xs",
                current === v.id
                  ? "border-slate-400 bg-slate-100 font-medium text-slate-900 dark:border-slate-500 dark:bg-slate-800 dark:text-white"
                  : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800",
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function StructureTab() {
  const { sheet, topic } = useSelectionInfo();
  if (!sheet) return <Empty>No sheet open.</Empty>;
  const branch = topic && topic.id !== sheet.rootTopicId ? topic : null;
  const override = branch?.structureOverride ?? null;

  return (
    <>
      <Section id="layout" title="Map structure">
        <StructurePicker
          label="Map structure"
          type={sheet.structure.type}
          variant={sheet.structure.variant ?? null}
          branch={false}
          onChange={(type, variant) =>
            edit("Change structure", (d) => {
              d.structure = { type, variant };
            })
          }
        />
      </Section>
      {branch && (
        <Section id="branch-structure" title="This branch">
          <label className="mb-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={override !== null}
              onChange={(e) =>
                edit("Branch structure", (d) => {
                  const t = d.topics[branch.id];
                  if (t)
                    t.structureOverride = e.target.checked
                      ? { type: "logic", variant: "right" }
                      : null;
                })
              }
            />
            Use its own structure
          </label>
          {override && (
            <StructurePicker
              label="Branch structure"
              type={override.type}
              variant={override.variant ?? null}
              branch
              onChange={(type, variant) =>
                edit("Branch structure", (d) => {
                  const t = d.topics[branch.id];
                  if (t) t.structureOverride = { type, variant };
                })
              }
            />
          )}
        </Section>
      )}
      {branch && (
        <Section id="position" title="Position">
          {branch.isFloating ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Floating topic: drag it anywhere, or drop it on a topic to attach it.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {(["x", "y"] as const).map((axis) => (
                  <label key={axis}>
                    <span className={labelClass}>Nudge {axis.toUpperCase()}</span>
                    <input
                      type="number"
                      step={10}
                      className={fieldClass}
                      value={branch.offset?.[axis] ?? 0}
                      onChange={(e) =>
                        edit(
                          "Nudge",
                          (d) => {
                            const o = { x: branch.offset?.x ?? 0, y: branch.offset?.y ?? 0 };
                            o[axis] = Number(e.target.value) || 0;
                            setOffset(d, branch.id, o);
                          },
                          `nudge-field:${branch.id}`,
                        )
                      }
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Alt + drag or Alt + arrow keys also nudge the topic.
              </p>
              {branch.offset && (
                <SmallButton
                  onClick={() => edit("Reset position", (d) => setOffset(d, branch.id, null))}
                >
                  Reset position
                </SmallButton>
              )}
            </div>
          )}
        </Section>
      )}
      <OverviewSection sheet={sheet} branchId={branch?.id ?? null} />
      <BacklinksSection />
    </>
  );
}
