/** Sheet tabs along the bottom of the editor: switch, add, rename, reorder, duplicate, delete. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import clsx from "clsx";
import { ChevronUp, Plus } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/Dialogs";
import type { SheetSummary } from "@/types/sheet";
import { moveInOrder, type SheetActions } from "./useSheets";

const item =
  "flex cursor-pointer items-center rounded-md px-3 py-1.5 text-sm outline-none data-[highlighted]:bg-slate-100 data-[disabled]:cursor-default data-[disabled]:opacity-40 dark:data-[highlighted]:bg-slate-800";

export function SheetTabs({ actions }: { actions: SheetActions }) {
  const { sheets = [], currentId } = actions;
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [deleting, setDeleting] = useState<SheetSummary | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const ids = sheets.map((s) => s.id);

  const startRename = (s: SheetSummary) => {
    setDraft(s.title);
    setEditing(s.id);
  };
  const commitRename = (s: SheetSummary) => {
    const title = draft.trim();
    setEditing(null);
    if (title && title !== s.title) void actions.rename(s.id, title);
  };

  return (
    <div
      className="flex h-9 shrink-0 items-stretch gap-0.5 overflow-x-auto border-t border-slate-200 bg-slate-50 px-2 dark:border-slate-800 dark:bg-slate-900"
      role="tablist"
      aria-label="Sheets"
    >
      {sheets.map((s, index) => {
        const active = s.id === currentId;
        if (editing === s.id) {
          return (
            <input
              key={s.id}
              className="my-1 w-36 rounded-md border border-slate-300 bg-white px-2 text-sm outline-none dark:border-slate-600 dark:bg-slate-950"
              aria-label="Sheet name"
              value={draft}
              maxLength={200}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => commitRename(s)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename(s);
                if (e.key === "Escape") setEditing(null);
              }}
            />
          );
        }
        return (
          <div
            key={s.id}
            className={clsx(
              "flex shrink-0 items-center rounded-b-md text-sm",
              active
                ? "-mt-px border-x border-b border-slate-200 bg-white font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
              dragging && dragging !== s.id && "outline-dashed outline-1 outline-slate-300",
            )}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              setDragging(s.id);
            }}
            onDragEnd={() => setDragging(null)}
            onDragOver={(e) => dragging && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging && dragging !== s.id)
                void actions.reorder(moveInOrder(ids, dragging, index));
              setDragging(null);
            }}
          >
            <button
              role="tab"
              aria-selected={active}
              className="max-w-48 truncate py-1 pl-3 pr-1"
              onClick={() => void actions.switchTo(s.id)}
              onDoubleClick={() => startRename(s)}
              title={active ? "Double-click to rename" : s.title}
            >
              {s.title}
            </button>
            <Menu.Root>
              <Menu.Trigger
                className="mr-1 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                aria-label={`Sheet actions for ${s.title}`}
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content
                  side="top"
                  align="start"
                  sideOffset={4}
                  className="card z-50 min-w-44 p-1 shadow-lg"
                >
                  <Menu.Item className={item} onSelect={() => startRename(s)}>
                    Rename
                  </Menu.Item>
                  <Menu.Item className={item} onSelect={() => void actions.duplicate(s.id)}>
                    Duplicate
                  </Menu.Item>
                  <Menu.Item
                    className={item}
                    disabled={index === 0}
                    onSelect={() => void actions.reorder(moveInOrder(ids, s.id, index - 1))}
                  >
                    Move left
                  </Menu.Item>
                  <Menu.Item
                    className={item}
                    disabled={index === sheets.length - 1}
                    onSelect={() => void actions.reorder(moveInOrder(ids, s.id, index + 1))}
                  >
                    Move right
                  </Menu.Item>
                  <Menu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-700" />
                  <Menu.Item
                    className={`${item} text-red-600`}
                    disabled={sheets.length < 2}
                    onSelect={() => setDeleting(s)}
                  >
                    Delete…
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>
        );
      })}
      <button
        className="btn-ghost my-1 shrink-0 px-2 py-0"
        aria-label="Add sheet"
        title="Add sheet"
        onClick={() => void actions.add()}
      >
        <Plus className="h-4 w-4" />
      </button>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this sheet?"
        description={`“${deleting?.title ?? ""}” will be deleted. Version history can bring it back.`}
        confirmLabel="Delete sheet"
        danger
        onConfirm={async () => {
          if (deleting) await actions.remove(deleting.id);
        }}
      />
    </div>
  );
}
