import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Team, TeamMember, TeamRole } from "@/types/api";
import { api, json } from "./client";
import { foldersKey, mapsKey } from "./maps";

export const teamsKey = ["teams"] as const;

export function useTeams() {
  return useQuery({ queryKey: teamsKey, queryFn: () => api<Team[]>("/teams") });
}

export function useTeamMembers(teamId: string | null) {
  return useQuery({
    queryKey: [...teamsKey, teamId, "members"],
    queryFn: () => api<TeamMember[]>(`/teams/${teamId}/members`),
    enabled: !!teamId,
  });
}

export type TeamAction =
  | { kind: "create"; name: string }
  | { kind: "rename"; id: string; name: string }
  | { kind: "delete"; id: string }
  | { kind: "add"; id: string; email: string; role?: TeamRole }
  | { kind: "role"; id: string; userId: string; role: TeamRole }
  | { kind: "remove"; id: string; userId: string };

export function runTeamAction(action: TeamAction): Promise<unknown> {
  switch (action.kind) {
    case "create":
      return api<Team>("/teams", { method: "POST", body: json({ name: action.name }) });
    case "rename":
      return api<Team>(`/teams/${action.id}`, {
        method: "PATCH",
        body: json({ name: action.name }),
      });
    case "delete":
      return api<undefined>(`/teams/${action.id}`, { method: "DELETE" });
    case "add":
      return api<TeamMember[]>(`/teams/${action.id}/members`, {
        method: "POST",
        body: json({ email: action.email, role: action.role ?? "member" }),
      });
    case "role":
      return api<TeamMember[]>(`/teams/${action.id}/members/${action.userId}`, {
        method: "PATCH",
        body: json({ role: action.role }),
      });
    case "remove":
      return api<undefined>(`/teams/${action.id}/members/${action.userId}`, {
        method: "DELETE",
      });
  }
}

/** Create, rename or delete a team, or change who's in it; refreshes teams, maps and folders. */
export function useTeamAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: runTeamAction,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: teamsKey });
      void qc.invalidateQueries({ queryKey: mapsKey });
      void qc.invalidateQueries({ queryKey: foldersKey });
    },
  });
}
