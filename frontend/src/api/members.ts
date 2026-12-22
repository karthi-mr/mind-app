/** People a map is shared with, and the comments that @mention you. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MapRole } from "@/types/api";
import { api, json } from "./client";
import { mapsKey } from "./maps";

export interface Member {
  user_id: string;
  display_name: string;
  email: string;
  role: MapRole;
  /** Can open the map because it's in their team. */
  via_team?: boolean;
}

export interface Mention {
  map_id: string;
  map_title: string;
  sheet_id: string;
  sheet_title: string;
  topic_id: string;
  topic_title: string;
  comment_id: string;
  text: string;
  author_name: string | null;
  created_at: string;
}

export const membersKey = (mapId: string) => ["members", mapId] as const;

export function useMembers(mapId: string | undefined) {
  return useQuery({
    queryKey: membersKey(mapId ?? ""),
    queryFn: () => api<Member[]>(`/maps/${mapId}/members`),
    enabled: !!mapId,
    staleTime: 30_000,
  });
}

export function useAddMember(mapId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; role: "editor" | "viewer" }) =>
      api<Member[]>(`/maps/${mapId}/members`, { method: "POST", body: json(body) }),
    onSuccess: (members) => qc.setQueryData(membersKey(mapId), members),
  });
}

export function useChangeRole(mapId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: "editor" | "viewer" }) =>
      api<Member[]>(`/maps/${mapId}/members/${userId}`, { method: "PATCH", body: json({ role }) }),
    onSuccess: (members) => qc.setQueryData(membersKey(mapId), members),
  });
}

/** The owner removes someone, or you leave a map shared with you. */
export function useRemoveMember(mapId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      api<void>(`/maps/${mapId}/members/${userId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: membersKey(mapId) });
      void qc.invalidateQueries({ queryKey: mapsKey });
    },
  });
}

export function useMentions() {
  return useQuery({ queryKey: ["mentions"], queryFn: () => api<Mention[]>("/mentions") });
}
