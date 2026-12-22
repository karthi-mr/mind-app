/** The folder tree in the dashboard sidebar, with new / rename / delete: the user's own
folders, or a team's. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import clsx from "clsx";
import { Folder as FolderIcon, FolderPlus, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { type FolderAction, useFolderAction, useFolders } from "@/api/maps";
import { ConfirmDialog, PromptDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import type { Folder } from "@/types/api";
import { folderRows } from "./folders";
import { menuContent, menuItem } from "./MapActionsMenu";

interface Props {
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Show this team's folders instead of the user's own. */
  teamId?: string | null;
  title?: string;
}

type Dialog =
  | { kind: "create"; parent: Folder | null }
  | { kind: "rename"; folder: Folder }
  | { kind: "delete"; folder: Folder }
  | null;

export function FolderList({ selected, onSelect, teamId = null, title = "Folders" }: Props) {
  const folders = useFolders(teamId);
  const action = useFolderAction();
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = (open: boolean) => !open && setDialog(null);

  const run = async (act: FolderAction) => {
    try {
      return await action.mutateAsync(act);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
      return undefined;
    }
  };

  return (
    <div className="mt-6">
      <div className="mb-1 flex items-center justify-between px-3">
        <h2 className="truncate text-xs font-semibold uppercase tracking-wide text-slate-500">
          {title}
        </h2>
        <button
          className="btn-ghost px-1.5 py-1"
          aria-label="New folder"
          title="New folder"
          onClick={() => setDialog({ kind: "create", parent: null })}
        >
          <FolderPlus className="h-4 w-4" />
        </button>
      </div>
      {folders.data?.length === 0 && (
        <p className="px-3 text-xs text-slate-500">Group maps into folders.</p>
      )}
      <ul className="space-y-0.5">
        {folderRows(folders.data ?? []).map(({ folder, depth }) => (
          <li key={folder.id} className="group flex items-center">
            <button
              className={clsx(
                "flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1.5 pr-1 text-left text-sm",
                selected === folder.id
                  ? "bg-slate-100 font-medium text-slate-900 dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
              )}
              style={{ paddingLeft: 12 + depth * 14 }}
              aria-current={selected === folder.id ? "page" : undefined}
              onClick={() => onSelect(folder.id)}
            >
              <FolderIcon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              <span className="truncate">{folder.name}</span>
            </button>
            <Menu.Root>
              <Menu.Trigger
                className="btn-ghost px-1 py-1 opacity-0 focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100"
                aria-label={`Folder actions for ${folder.name}`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="start" sideOffset={4} className={menuContent}>
                  <Menu.Item
                    className={menuItem}
                    onSelect={() => setDialog({ kind: "create", parent: folder })}
                  >
                    <FolderPlus className="h-4 w-4" /> New subfolder…
                  </Menu.Item>
                  <Menu.Item
                    className={menuItem}
                    onSelect={() => setDialog({ kind: "rename", folder })}
                  >
                    <Pencil className="h-4 w-4" /> Rename…
                  </Menu.Item>
                  <Menu.Item
                    className={`${menuItem} text-red-600`}
                    onSelect={() => setDialog({ kind: "delete", folder })}
                  >
                    <Trash2 className="h-4 w-4" /> Delete…
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </li>
        ))}
      </ul>

      <PromptDialog
        open={dialog?.kind === "create"}
        onOpenChange={close}
        title={
          dialog?.kind === "create" && dialog.parent
            ? `New folder in “${dialog.parent.name}”`
            : "New folder"
        }
        label="Name"
        confirmLabel="Create"
        onSubmit={async (name) => {
          const parent = dialog?.kind === "create" ? dialog.parent : null;
          const created = await run({
            kind: "create",
            name,
            parent_id: parent?.id ?? null,
            team_id: teamId,
          });
          if (created) onSelect(created.id);
        }}
      />
      <PromptDialog
        open={dialog?.kind === "rename"}
        onOpenChange={close}
        title="Rename folder"
        label="Name"
        initial={dialog?.kind === "rename" ? dialog.folder.name : ""}
        onSubmit={async (name) => {
          if (dialog?.kind === "rename") await run({ kind: "rename", id: dialog.folder.id, name });
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onOpenChange={close}
        title="Delete this folder?"
        description="Its maps and subfolders move up a level. No maps are deleted."
        confirmLabel="Delete folder"
        danger
        onConfirm={async () => {
          if (dialog?.kind !== "delete") return;
          await run({ kind: "delete", id: dialog.folder.id });
          if (selected === dialog.folder.id) onSelect(dialog.folder.parent_id);
        }}
      />
    </div>
  );
}
