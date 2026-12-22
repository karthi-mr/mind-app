/** Manage team: who's in it and their roles, rename, leave or delete. Owners manage; members
can see who's in the team and leave it. */
import * as Dialog from "@radix-ui/react-dialog";
import { LogOut, Trash2, UserPlus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useMe } from "@/api/auth";
import { type TeamAction, useTeamAction, useTeamMembers } from "@/api/teams";
import { ConfirmDialog, PromptDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import type { Team, TeamRole } from "@/types/api";

const panel =
  "card fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6 shadow-xl";

interface Props {
  team: Team;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the user leaves or deletes the team. */
  onGone: () => void;
}

export function TeamDialog({ team, open, onOpenChange, onGone }: Props) {
  const me = useMe();
  const members = useTeamMembers(open ? team.id : null);
  const action = useTeamAction();
  const [email, setEmail] = useState("");
  const [confirm, setConfirm] = useState<"leave" | "delete" | null>(null);
  const [renaming, setRenaming] = useState(false);
  const isOwner = team.role === "owner";

  const run = async (act: TeamAction, message?: string): Promise<boolean> => {
    try {
      await action.mutateAsync(act);
      if (message) toast(message);
      void members.refetch();
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
      return false;
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!address) return;
    if (await run({ kind: "add", id: team.id, email: address }, `Added ${address}`)) setEmail("");
  };

  return (
    <>
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
          <Dialog.Content className={panel}>
            <Dialog.Title className="text-lg font-semibold">{team.name}</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Everyone in the team can open and edit the team&apos;s maps.
              {isOwner ? " As an owner you can add people and change roles." : ""}
            </Dialog.Description>

            {isOwner && (
              <form onSubmit={(e) => void add(e)} className="mt-4 flex gap-2">
                <input
                  className="input flex-1"
                  type="email"
                  placeholder="Their MindForge email"
                  aria-label="Email of the person to add"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button className="btn-primary" disabled={action.isPending || !email.trim()}>
                  <UserPlus className="h-4 w-4" /> Add
                </button>
              </form>
            )}

            <ul
              className="mt-4 divide-y divide-slate-100 dark:divide-white/10"
              aria-label="Members"
            >
              {members.data?.map((m) => {
                const self = m.user_id === me.data?.id;
                return (
                  <li key={m.user_id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {m.display_name}
                        {self && <span className="font-normal text-slate-500"> (you)</span>}
                      </div>
                      <div className="truncate text-xs text-slate-500">{m.email}</div>
                    </div>
                    {isOwner && !self ? (
                      <>
                        <select
                          className="input w-auto py-1 pr-9 text-sm"
                          aria-label={`Role for ${m.display_name}`}
                          value={m.role}
                          onChange={(e) =>
                            void run({
                              kind: "role",
                              id: team.id,
                              userId: m.user_id,
                              role: e.target.value as TeamRole,
                            })
                          }
                        >
                          <option value="member">Member</option>
                          <option value="owner">Owner</option>
                        </select>
                        <button
                          className="btn-ghost px-2 py-1 text-red-600"
                          aria-label={`Remove ${m.display_name}`}
                          onClick={() =>
                            void run(
                              { kind: "remove", id: team.id, userId: m.user_id },
                              `Removed ${m.display_name}`,
                            )
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-medium capitalize text-slate-500">
                        {m.role}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="mt-6 flex flex-wrap items-center gap-2">
              {isOwner && (
                <button className="btn-ghost" onClick={() => setRenaming(true)}>
                  Rename
                </button>
              )}
              <button className="btn-ghost" onClick={() => setConfirm("leave")}>
                <LogOut className="h-4 w-4" /> Leave team
              </button>
              {isOwner && (
                <button className="btn-ghost text-red-600" onClick={() => setConfirm("delete")}>
                  <Trash2 className="h-4 w-4" /> Delete team
                </button>
              )}
              <Dialog.Close className="btn-primary ml-auto">Done</Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <PromptDialog
        open={renaming}
        onOpenChange={setRenaming}
        title="Rename team"
        label="Team name"
        initial={team.name}
        onSubmit={async (name) => {
          await run({ kind: "rename", id: team.id, name });
        }}
      />
      <ConfirmDialog
        open={confirm === "leave"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Leave “${team.name}”?`}
        description="You'll stop seeing the team's maps. Maps you made stay in the team."
        confirmLabel="Leave team"
        danger
        onConfirm={async () => {
          if (!me.data) return;
          if (await run({ kind: "remove", id: team.id, userId: me.data.id }, "You left the team")) {
            onOpenChange(false);
            onGone();
          }
        }}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Delete “${team.name}”?`}
        description="The team and its folders are removed. Its maps aren't deleted: each one goes back to the person who made it."
        confirmLabel="Delete team"
        danger
        onConfirm={async () => {
          if (await run({ kind: "delete", id: team.id }, "Team deleted")) {
            onOpenChange(false);
            onGone();
          }
        }}
      />
    </>
  );
}
