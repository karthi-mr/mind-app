import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MapSort, MapSummary, MapView } from "@/types/api";
import { api, json } from "./client";

export interface MapListParams {
  view: MapView;
  sort: MapSort;
  q: string;
}

export const mapsKey = ["maps"] as const;

export function useMaps(params: MapListParams) {
  const search = new URLSearchParams({ view: params.view, sort: params.sort });
  if (params.q.trim()) search.set("q", params.q.trim());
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

export function useCreateMap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (title: string) =>
      api<MapSummary>("/maps", { method: "POST", body: json({ title }) }),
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
