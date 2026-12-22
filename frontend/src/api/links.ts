/** Links between maps (backlinks) and labels across all maps. */
import { useQuery } from "@tanstack/react-query";
import type { MapSummary, SearchHit } from "@/types/api";
import { api } from "./client";
import { mapsKey } from "./maps";

export interface LabelCount {
  label: string;
  count: number;
  maps: number;
}

export const labelsKey = ["labels"] as const;

export function useBacklinks(mapId: string | undefined) {
  return useQuery({
    queryKey: ["backlinks", mapId],
    queryFn: () => api<SearchHit[]>(`/maps/${mapId}/backlinks`),
    enabled: !!mapId,
    staleTime: 30_000,
  });
}

export function useLabels() {
  return useQuery({ queryKey: labelsKey, queryFn: () => api<LabelCount[]>("/labels") });
}

export function useLabelTopics(label: string | null) {
  return useQuery({
    queryKey: [...labelsKey, "topics", label],
    queryFn: () => api<SearchHit[]>(`/labels/topics?label=${encodeURIComponent(label ?? "")}`),
    enabled: !!label,
  });
}

/** The user's active maps, for pickers; fetched only once `enabled` is true. */
export function useMapChoices(enabled: boolean) {
  return useQuery({
    queryKey: [...mapsKey, "choices"],
    queryFn: () => api<MapSummary[]>("/maps?view=active&sort=updated_desc"),
    enabled,
    staleTime: 30_000,
  });
}

export function topicHref(h: SearchHit): string {
  return `/maps/${h.map_id}?sheet=${h.sheet_id}&topic=${encodeURIComponent(h.topic_id)}`;
}
