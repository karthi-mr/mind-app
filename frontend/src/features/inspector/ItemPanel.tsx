/** Inspector content when a relationship or boundary (not a topic) is selected. */
import { Trash2 } from "lucide-react";
import { deleteSelection } from "@/features/editor/commands";
import { useDocStore, type ItemRef } from "@/store/documentStore";
import {
  getBoundary,
  getRelationship,
  updateBoundary,
  updateRelationship,
} from "@/store/extrasOps";
import { edit, fieldClass, labelClass } from "./inspectorState";
import { ColorField, Empty, Section, Segmented, SmallButton } from "./shared";

const DASHES = [
  { id: "solid", label: "Solid" },
  { id: "dashed", label: "Dashed" },
  { id: "dotted", label: "Dotted" },
] as const;

export function ItemPanel({ item }: { item: ItemRef }) {
  const sheet = useDocStore((s) => s.sheet);
  if (!sheet) return null;
  if (item.kind === "relationship") {
    const r = getRelationship(sheet, item.id);
    if (!r) return <Empty>This relationship no longer exists.</Empty>;
    const set = (
      label: string,
      patch: Parameters<typeof updateRelationship>[2],
      coalesce?: string,
    ) => edit(label, (d) => updateRelationship(d, r.id, patch), coalesce && `${coalesce}:${r.id}`);
    const from = sheet.topics[r.from]?.title ?? "";
    const to = sheet.topics[r.to]?.title ?? "";
    return (
      <>
        <Section
          id="relationship"
          title="Relationship"
          action={<DeleteButton what="relationship" />}
        >
          <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
            {from} → {to}
          </p>
          <label>
            <span className={labelClass}>Label</span>
            <input
              className={fieldClass}
              aria-label="Relationship label"
              value={r.label}
              maxLength={500}
              onChange={(e) => set("Relationship label", { label: e.target.value }, "rel-label")}
            />
          </label>
        </Section>
        <Section id="relationship-style" title="Line">
          <div className="space-y-2.5">
            <ColorField
              label="Colour"
              value={r.style.color}
              fallback="#64748b"
              onChange={(color) => set("Relationship colour", { style: { color } }, "rel-color")}
              onReset={() => set("Relationship colour", { style: { color: undefined } })}
            />
            <div className="flex items-center gap-2">
              <label
                htmlFor="mf-rel-width"
                className="w-20 text-sm text-slate-600 dark:text-slate-300"
              >
                Width
              </label>
              <input
                id="mf-rel-width"
                type="range"
                min={1}
                max={8}
                step={0.5}
                value={r.style.width ?? 2}
                onChange={(e) =>
                  set("Relationship width", { style: { width: Number(e.target.value) } }, "rel-w")
                }
                className="flex-1 accent-brand-500"
              />
            </div>
            <Segmented
              label="Relationship dash"
              options={[...DASHES]}
              value={r.style.dash ?? "dashed"}
              onChange={(dash) => set("Relationship dash", { style: { dash } })}
            />
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(r.style.arrowStart)}
                  onChange={(e) =>
                    set("Arrow", { style: { arrowStart: e.target.checked || undefined } })
                  }
                />
                Arrow at start
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={r.style.arrowEnd ?? true}
                  onChange={(e) =>
                    set("Arrow", { style: { arrowEnd: e.target.checked ? undefined : false } })
                  }
                />
                Arrow at end
              </label>
            </div>
            <SmallButton
              disabled={r.controlPoints.length === 0}
              onClick={() => set("Reset curve", { controlPoints: [] })}
            >
              Reset curve
            </SmallButton>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Drag the round handles on the canvas to bend the line.
            </p>
          </div>
        </Section>
      </>
    );
  }

  const b = getBoundary(sheet, item.id);
  if (!b) return <Empty>This boundary no longer exists.</Empty>;
  const set = (label: string, patch: Parameters<typeof updateBoundary>[2], coalesce?: string) =>
    edit(label, (d) => updateBoundary(d, b.id, patch), coalesce && `${coalesce}:${b.id}`);
  return (
    <>
      <Section id="boundary" title="Boundary" action={<DeleteButton what="boundary" />}>
        <label>
          <span className={labelClass}>Title</span>
          <input
            className={fieldClass}
            aria-label="Boundary title"
            value={b.title}
            maxLength={200}
            placeholder="No title"
            onChange={(e) => set("Boundary title", { title: e.target.value }, "boundary-title")}
          />
        </label>
      </Section>
      <Section id="boundary-style" title="Style">
        <div className="space-y-2.5">
          <Segmented
            label="Boundary shape"
            options={[
              { id: "rounded", label: "Rounded" },
              { id: "rect", label: "Rectangle" },
              { id: "wave", label: "Wave" },
            ]}
            value={b.style.shape ?? "rounded"}
            onChange={(shape) => set("Boundary shape", { style: { shape } })}
          />
          <ColorField
            label="Fill"
            value={b.style.fill}
            fallback="#fde68a"
            onChange={(fill) => set("Boundary fill", { style: { fill } }, "boundary-fill")}
            onReset={() => set("Boundary fill", { style: { fill: undefined } })}
          />
          <ColorField
            label="Border"
            value={b.style.borderColor}
            fallback="#94a3b8"
            onChange={(borderColor) =>
              set("Boundary border", { style: { borderColor } }, "boundary-border")
            }
            onReset={() => set("Boundary border", { style: { borderColor: undefined } })}
          />
          <Segmented
            label="Boundary dash"
            options={[...DASHES]}
            value={b.style.borderDash ?? "dashed"}
            onChange={(borderDash) => set("Boundary dash", { style: { borderDash } })}
          />
        </div>
      </Section>
    </>
  );
}

function DeleteButton({ what }: { what: string }) {
  return (
    <SmallButton
      aria-label={`Delete ${what}`}
      title={`Delete ${what} (Delete)`}
      onClick={() => deleteSelection()}
    >
      <Trash2 className="h-3.5 w-3.5" />
    </SmallButton>
  );
}
