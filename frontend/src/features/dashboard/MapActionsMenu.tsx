/** The ⋯ menu on a map card or row: open, rename, duplicate, star, move, archive, trash. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  ExternalLink,
  FolderInput,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Star,
  Trash2,
  UserRound,
  UsersRound,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { type MapAction, useFolders, useMapAction } from "@/api/maps";
import { useTeams } from "@/api/teams";
import { ConfirmDialog, PromptDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import { forgetRecentMap } from "@/lib/recent";
import type { MapSummary } from "@/types/api";
import { folderRows } from "./folders";

export const menuItem =
  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800";
export const menuContent = "card z-50 min-w-52 p-1 shadow-lg";

export function MapActionsMenu({ map }: { map: MapSummary }) {
  const navigate = useNavigate();
  const action = useMapAction();
  // Folders of the map's own space: the user's, or its team's.
  const folders = useFolders(map.team_id ?? null);
  const teams = useTeams();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const inTrash = map.deleted_at !== null;
  // Team members may file, star and archive a team map; only its maker moves or trashes it.
  const isOwner = !map.role || map.role === "owner";
  const teamName = (id: string) => teams.data?.find((t) => t.id === id)?.name ?? "the team";

  const run = async (act: MapAction, message?: string) => {
    try {
      const result = await action.mutateAsync({ id: map.id, action: act });
      if (message) toast(message);
      return result;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
      return undefined;
    }
  };

  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          className="btn-ghost px-1.5 py-1"
          aria-label={`Actions for ${map.title}`}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={4} className={menuContent}>
            {inTrash ? (
              <>
                <Menu.Item
                  className={menuItem}
                  onSelect={() => void run({ kind: "restore" }, "Map restored")}
                >
                  <RotateCcw className="h-4 w-4" /> Restore
                </Menu.Item>
                <Menu.Item
                  className={`${menuItem} text-red-600`}
                  onSelect={() => setDeleting(true)}
                >
                  <Trash2 className="h-4 w-4" /> Delete forever…
                </Menu.Item>
              </>
            ) : (
              <>
                <Menu.Item className={menuItem} onSelect={() => navigate(`/maps/${map.id}`)}>
                  <ExternalLink className="h-4 w-4" /> Open
                </Menu.Item>
                <Menu.Item className={menuItem} onSelect={() => setRenaming(true)}>
                  <Pencil className="h-4 w-4" /> Rename…
                </Menu.Item>
                <Menu.Item
                  className={menuItem}
                  onSelect={() => void run({ kind: "duplicate" }, `Made a copy of “${map.title}”`)}
                >
                  <Copy className="h-4 w-4" /> Duplicate
                </Menu.Item>
                <Menu.Item
                  className={menuItem}
                  onSelect={() =>
                    void run({ kind: "update", body: { is_starred: !map.is_starred } })
                  }
                >
                  <Star className="h-4 w-4" /> {map.is_starred ? "Unstar" : "Star"}
                </Menu.Item>
                <Menu.Sub>
                  <Menu.SubTrigger className={menuItem}>
                    <FolderInput className="h-4 w-4" /> Move to folder
                  </Menu.SubTrigger>
                  <Menu.Portal>
                    <Menu.SubContent className={`${menuContent} max-h-80 overflow-y-auto`}>
                      <Menu.Item
                        className={menuItem}
                        onSelect={() =>
                          void run({ kind: "update", body: { folder_id: null } }, "Moved")
                        }
                      >
                        <span className="w-4">
                          {map.folder_id === null && <Check className="h-4 w-4" />}
                        </span>
                        No folder
                      </Menu.Item>
                      {folderRows(folders.data ?? []).map(({ folder, depth }) => (
                        <Menu.Item
                          key={folder.id}
                          className={menuItem}
                          style={{ paddingLeft: 8 + depth * 14 }}
                          onSelect={() =>
                            void run(
                              { kind: "update", body: { folder_id: folder.id } },
                              `Moved to “${folder.name}”`,
                            )
                          }
                        >
                          <span className="w-4">
                            {map.folder_id === folder.id && <Check className="h-4 w-4" />}
                          </span>
                          {folder.name}
                        </Menu.Item>
                      ))}
                    </Menu.SubContent>
                  </Menu.Portal>
                </Menu.Sub>
                {isOwner && (map.team_id || (teams.data?.length ?? 0) > 0) && (
                  <Menu.Sub>
                    <Menu.SubTrigger className={menuItem}>
                      <UsersRound className="h-4 w-4" /> Move to team
                    </Menu.SubTrigger>
                    <Menu.Portal>
                      <Menu.SubContent className={`${menuContent} max-h-80 overflow-y-auto`}>
                        <Menu.Item
                          className={menuItem}
                          onSelect={() =>
                            void run(
                              { kind: "update", body: { team_id: null } },
                              "Moved to your own maps",
                            )
                          }
                        >
                          <span className="w-4">
                            {!map.team_id && <Check className="h-4 w-4" />}
                          </span>
                          <UserRound className="h-4 w-4" /> My maps
                        </Menu.Item>
                        {teams.data?.map((team) => (
                          <Menu.Item
                            key={team.id}
                            className={menuItem}
                            onSelect={() =>
                              void run(
                                { kind: "update", body: { team_id: team.id } },
                                `Moved to “${teamName(team.id)}”`,
                              )
                            }
                          >
                            <span className="w-4">
                              {map.team_id === team.id && <Check className="h-4 w-4" />}
                            </span>
                            <UsersRound className="h-4 w-4" /> {team.name}
                          </Menu.Item>
                        ))}
                      </Menu.SubContent>
                    </Menu.Portal>
                  </Menu.Sub>
                )}
                <Menu.Item
                  className={menuItem}
                  onSelect={() =>
                    void run(
                      { kind: "update", body: { archived: map.archived_at === null } },
                      map.archived_at === null ? "Map archived" : "Map unarchived",
                    )
                  }
                >
                  {map.archived_at === null ? (
                    <>
                      <Archive className="h-4 w-4" /> Archive
                    </>
                  ) : (
                    <>
                      <ArchiveRestore className="h-4 w-4" /> Unarchive
                    </>
                  )}
                </Menu.Item>
                {isOwner && (
                  <>
                    <Menu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-700" />
                    <Menu.Item
                      className={`${menuItem} text-red-600`}
                      onSelect={() => void run({ kind: "trash" }, "Moved to the trash")}
                    >
                      <Trash2 className="h-4 w-4" /> Move to trash
                    </Menu.Item>
                  </>
                )}
              </>
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <PromptDialog
        open={renaming}
        onOpenChange={setRenaming}
        title="Rename map"
        label="Title"
        initial={map.title}
        onSubmit={async (title) => {
          await run({ kind: "update", body: { title } });
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this map forever?"
        description={`“${map.title}” and its files will be deleted. This can't be undone.`}
        confirmLabel="Delete forever"
        danger
        onConfirm={async () => {
          await run({ kind: "delete" }, "Map deleted");
          forgetRecentMap(map.id);
        }}
      />
    </>
  );
}
