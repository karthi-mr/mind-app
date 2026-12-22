/** Share a map with other MindForge users, who can then edit it (or view it) live. */
import * as Dialog from "@radix-ui/react-dialog";
import { UserMinus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMe } from "@/api/auth";
import {
  useAddMember,
  useChangeRole,
  useMembers,
  useRemoveMember,
  type Member,
} from "@/api/members";
import { toast } from "@/components/toastStore";
import type { MapRole } from "@/types/api";

const panel =
  "card fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(94vw,32rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6";

const ROLE_LABEL: Record<MapRole, string> = {
  owner: "Owner",
  editor: "Can edit",
  viewer: "Can view",
};

interface Props {
  mapId: string;
  role: MapRole;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MembersDialog({ mapId, role, open, onOpenChange }: Props) {
  const members = useMembers(open ? mapId : undefined);
  const add = useAddMember(mapId);
  const { data: me } = useMe();
  const [email, setEmail] = useState("");
  const [newRole, setNewRole] = useState<"editor" | "viewer">("editor");
  const isOwner = role === "owner";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await add.mutateAsync({ email: email.trim(), role: newRole });
      toast(`Shared with ${email.trim()}`, "success");
      setEmail("");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't share the map", "error");
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className={panel}>
          <Dialog.Title className="text-lg font-semibold">Share with people</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {isOwner
              ? "People you add can open this map from “Shared with me”. Editors change it with you in real time."
              : "Who this map is shared with. Only its owner can add or remove people."}
          </Dialog.Description>

          {isOwner && (
            <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={submit}>
              <label className="min-w-0 flex-1 text-sm">
                <span className="mb-1 block font-medium">Email</span>
                <input
                  className="input"
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">Access</span>
                <select
                  className="input"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "editor" | "viewer")}
                >
                  <option value="editor">Can edit</option>
                  <option value="viewer">Can view</option>
                </select>
              </label>
              <button className="btn-primary" disabled={add.isPending || !email.trim()}>
                Share
              </button>
            </form>
          )}

          <h3 className="mt-5 text-sm font-semibold">People with access</h3>
          {members.isLoading && <p className="mt-2 text-sm text-slate-500">Loading…</p>}
          <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-800">
            {(members.data ?? []).map((m) => (
              <MemberRow
                key={m.user_id}
                mapId={mapId}
                member={m}
                isOwner={isOwner}
                isMe={m.user_id === me?.id}
              />
            ))}
          </ul>
          <div className="mt-5 flex justify-end">
            <Dialog.Close className="btn-ghost">Done</Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MemberRow({
  mapId,
  member,
  isOwner,
  isMe,
}: {
  mapId: string;
  member: Member;
  isOwner: boolean;
  isMe: boolean;
}) {
  const change = useChangeRole(mapId);
  const remove = useRemoveMember(mapId);
  const navigate = useNavigate();
  const name = `${member.display_name}${isMe ? " (you)" : ""}`;
  const run = async (task: Promise<unknown>, done?: () => void) => {
    try {
      await task;
      done?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Something went wrong", "error");
    }
  };
  const canEditRow = isOwner && member.role !== "owner";
  return (
    <li className="flex items-center gap-2 py-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{name}</div>
        <div className="truncate text-xs text-slate-500">{member.email}</div>
      </div>
      {canEditRow ? (
        <select
          className="input w-auto py-1 text-sm"
          aria-label={`Access for ${member.display_name}`}
          value={member.role}
          onChange={(e) =>
            void run(
              change.mutateAsync({
                userId: member.user_id,
                role: e.target.value as "editor" | "viewer",
              }),
            )
          }
        >
          <option value="editor">Can edit</option>
          <option value="viewer">Can view</option>
        </select>
      ) : (
        <span className="text-xs text-slate-500">{ROLE_LABEL[member.role]}</span>
      )}
      {(canEditRow || (isMe && member.role !== "owner")) && (
        <button
          className="btn-ghost px-1.5 py-1"
          aria-label={isMe ? "Leave this map" : `Remove ${member.display_name}`}
          title={isMe ? "Leave this map" : "Remove"}
          onClick={() =>
            void run(remove.mutateAsync(member.user_id), () => {
              if (isMe) navigate("/maps");
              else toast(`${member.display_name} no longer has access`);
            })
          }
        >
          <UserMinus className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}
