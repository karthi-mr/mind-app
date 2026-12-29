/** Toolbar menu: dim topics that don't carry the chosen markers or labels. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, Filter } from "lucide-react";
import { useMemo } from "react";
import { MarkerGlyph } from "@/icons/MarkerGlyph";
import { markerById } from "@/icons/markerDefs";
import { useDocStore } from "@/store/documentStore";
import { usedMarkersAndLabels } from "./search";
import { filterActive, useViewStore } from "./viewStore";

const item =
  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-hidden data-highlighted:bg-slate-100 dark:data-highlighted:bg-slate-800";

export function FilterMenu() {
  const sheet = useDocStore((s) => s.sheet);
  const filter = useViewStore((s) => s.filter);
  const setFilter = useViewStore((s) => s.setFilter);
  const used = useMemo(
    () => (sheet ? usedMarkersAndLabels(sheet) : { markers: [], labels: [] }),
    [sheet],
  );
  const active = filterActive(filter);
  const toggle = (kind: "markers" | "labels", value: string) => {
    const list = filter[kind];
    setFilter({
      ...filter,
      [kind]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    });
  };

  return (
    <Menu.Root>
      <Menu.Trigger
        className={`btn-ghost relative px-2 ${active ? "text-brand-600 dark:text-brand-300" : ""}`}
        aria-label={active ? "Filter (active)" : "Filter"}
        title="Filter by marker or label"
      >
        <Filter className="h-4 w-4" />
        {active && (
          <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-brand-500" />
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          className="card z-50 max-h-[70vh] min-w-56 overflow-y-auto p-1 shadow-lg"
        >
          {used.markers.length === 0 && used.labels.length === 0 && (
            <p className="max-w-60 px-2 py-1.5 text-sm text-slate-500">
              Add markers or labels to topics to filter by them.
            </p>
          )}
          {used.markers.length > 0 && (
            <Menu.Label className="px-2 pb-1 pt-1.5 text-xs font-semibold uppercase text-slate-500">
              Markers
            </Menu.Label>
          )}
          {used.markers.map((m) => (
            <Menu.CheckboxItem
              key={m}
              className={item}
              checked={filter.markers.includes(m)}
              onCheckedChange={() => toggle("markers", m)}
              onSelect={(e) => e.preventDefault()}
            >
              <span className="flex w-4 justify-center">
                <Menu.ItemIndicator>
                  <Check className="h-3.5 w-3.5" />
                </Menu.ItemIndicator>
              </span>
              <MarkerGlyph id={m} size={16} />
              {markerById(m)?.label ?? m}
            </Menu.CheckboxItem>
          ))}
          {used.labels.length > 0 && (
            <Menu.Label className="px-2 pb-1 pt-2 text-xs font-semibold uppercase text-slate-500">
              Labels
            </Menu.Label>
          )}
          {used.labels.map((l) => (
            <Menu.CheckboxItem
              key={l}
              className={item}
              checked={filter.labels.includes(l)}
              onCheckedChange={() => toggle("labels", l)}
              onSelect={(e) => e.preventDefault()}
            >
              <span className="flex w-4 justify-center">
                <Menu.ItemIndicator>
                  <Check className="h-3.5 w-3.5" />
                </Menu.ItemIndicator>
              </span>
              <span className="rounded-sm bg-slate-100 px-1.5 text-xs dark:bg-slate-800">{l}</span>
            </Menu.CheckboxItem>
          ))}
          {active && (
            <>
              <Menu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-800" />
              <Menu.Item className={item} onSelect={() => setFilter({ markers: [], labels: [] })}>
                Clear filter
              </Menu.Item>
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
