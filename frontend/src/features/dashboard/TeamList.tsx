/** The Teams section of the dashboard sidebar: each team the user is in, and New team. */
import clsx from "clsx";
import { Plus, UsersRound } from "lucide-react";
import { useState } from "react";
import { useTeamAction, useTeams } from "@/api/teams";
import { PromptDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import type { Team } from "@/types/api";

interface Props {
  selected: string | null;
  onSelect: (id: string) => void;
}

export function TeamList({ selected, onSelect }: Props) {
  const teams = useTeams();
  const action = useTeamAction();
  const [creating, setCreating] = useState(false);

  return (
    <div className="mt-6">
      <div className="mb-1 flex items-center justify-between px-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Teams</h2>
        <button
          className="btn-ghost px-1.5 py-1"
          aria-label="New team"
          title="New team"
          onClick={() => setCreating(true)}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {teams.data?.length === 0 && (
        <p className="px-3 text-xs text-slate-500">
          Make a team to share a space of maps with other people.
        </p>
      )}
      <ul className="space-y-0.5">
        {teams.data?.map((team) => (
          <li key={team.id}>
            <button
              className={clsx(
                "flex w-full min-w-0 items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm",
                selected === team.id
                  ? "bg-slate-100 font-medium text-slate-900 dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
              )}
              aria-current={selected === team.id ? "page" : undefined}
              onClick={() => onSelect(team.id)}
            >
              <UsersRound className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              <span className="truncate">{team.name}</span>
              <span className="ml-auto text-xs text-slate-400">{team.member_count}</span>
            </button>
          </li>
        ))}
      </ul>
      <PromptDialog
        open={creating}
        onOpenChange={setCreating}
        title="New team"
        label="Team name"
        confirmLabel="Create team"
        onSubmit={async (name) => {
          try {
            const team = (await action.mutateAsync({ kind: "create", name })) as Team;
            toast(`Made “${team.name}”. Add people from Manage team.`);
            onSelect(team.id);
          } catch (e) {
            toast(e instanceof Error ? e.message : "Couldn't make the team", "error");
          }
        }}
      />
    </div>
  );
}
