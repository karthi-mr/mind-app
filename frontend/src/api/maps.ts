import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Folder, MapSort, MapSummary, MapView, SearchHit } from "@/types/api";
import { api, json } from "./client";

export interface MapListParams {
  view: MapView;
  sort: MapSort;
  q: string;
  folderId?: string | null;
  /** List a team's maps instead of the user's own. */
  teamId?: string | null;
}

export const mapsKey = ["maps"] as const;
export const foldersKey = ["folders"] as const;

export function useMaps(params: MapListParams) {
  const search = new URLSearchParams({ view: params.view, sort: params.sort });
  if (params.q.trim()) search.set("q", params.q.trim());
  if (params.folderId) search.set("folder_id", params.folderId);
  if (params.teamId) search.set("team_id", params.teamId);
  return useQuery({
    queryKey: [...mapsKey, params],
    queryFn: () => api<MapSummary[]>(`/maps?${search.toString()}`),
  });
}

export function useMap(id: string) {
  return useQuery({
    queryKey: [...mapsKey, "one", id],
    queryFn: () => api<MapSummary>(`/maps/${id}`),
  });
}

export interface NewMap {
  title: string;
  folder_id?: string | null;
  template_id?: string;
  team_id?: string | null;
}

export function useCreateMap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewMap | string) =>
      api<MapSummary>("/maps", {
        method: "POST",
        body: json(typeof body === "string" ? { title: body } : body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: mapsKey }),
  });
}

export function useRenameMap(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (title: string) =>
      api<MapSummary>(`/maps/${id}`, { method: "PATCH", body: json({ title }) }),
    onSuccess: (updated) => {
      qc.setQueryData([...mapsKey, "one", id], updated);
      void qc.invalidateQueries({ queryKey: mapsKey, exact: false, refetchType: "none" });
    },
  });
}

export type MapAction =
  | {
      kind: "update";
      body: {
        title?: string;
        is_starred?: boolean;
        folder_id?: string | null;
        archived?: boolean;
        team_id?: string | null;
      };
    }
  | { kind: "duplicate" | "trash" | "restore" | "delete" };

export function runMapAction(id: string, action: MapAction): Promise<MapSummary | undefined> {
  switch (action.kind) {
    case "update":
      return api<MapSummary>(`/maps/${id}`, { method: "PATCH", body: json(action.body) });
    case "delete":
      return api<undefined>(`/maps/${id}`, { method: "DELETE" });
    default:
      return api<MapSummary>(`/maps/${id}/${action.kind}`, { method: "POST" });
  }
}

/** Star, archive, move, duplicate, trash, restore or delete a map; refreshes the lists. */
export function useMapAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: MapAction }) => runMapAction(id, action),
    onSuccess: () => qc.invalidateQueries({ queryKey: mapsKey }),
  });
}

/** Delete every map in the trash for good. Resolves to how many were deleted. */
export function useEmptyTrash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ deleted: number }>("/maps/trash/empty", { method: "POST" }).then((r) => r.deleted),
    onSuccess: () => qc.invalidateQueries({ queryKey: mapsKey }),
  });
}

/** The user's own folders, or a team's. */
export function useFolders(teamId?: string | null) {
  return useQuery({
    queryKey: [...foldersKey, teamId ?? "mine"],
    queryFn: () => api<Folder[]>(teamId ? `/folders?team_id=${teamId}` : "/folders"),
  });
}

export type FolderAction =
  | { kind: "create"; name: string; parent_id: string | null; team_id?: string | null }
  | { kind: "rename"; id: string; name: string }
  | { kind: "delete"; id: string };

export function useFolderAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: FolderAction): Promise<Folder | undefined> => {
      if (action.kind === "create")
        return api<Folder>("/folders", {
          method: "POST",
          body: json({
            name: action.name,
            parent_id: action.parent_id,
            team_id: action.team_id ?? null,
          }),
        });
      if (action.kind === "rename")
        return api<Folder>(`/folders/${action.id}`, {
          method: "PATCH",
          body: json({ name: action.name }),
        });
      return api<undefined>(`/folders/${action.id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: foldersKey });
      void qc.invalidateQueries({ queryKey: mapsKey });
    },
  });
}

export function useTopicSearch(q: string) {
  const query = q.trim();
  return useQuery({
    queryKey: ["search", query],
    queryFn: () => api<SearchHit[]>(`/search?q=${encodeURIComponent(query)}&limit=8`),
    enabled: query.length > 0,
  });
}
