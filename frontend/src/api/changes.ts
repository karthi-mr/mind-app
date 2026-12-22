import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "./client";

export interface MapChange {
  id: string;
  sheet_id: string;
  sheet_title: string;
  user_id: string | null;
  user_name: string;
  created_at: string;
  updated_at: string;
  items: string[];
  added: number;
  removed: number;
  edited: number;
  is_undo: boolean;
  undone_at: string | null;
  undone_by: string | null;
  can_undo: boolean;
}

const PAGE = 30;

export const changesKey = (mapId: string) => ["changes", mapId] as const;

/** The map's change history, newest first, a page at a time. */
export function useChanges(mapId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: changesKey(mapId),
    enabled,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<MapChange[]>(
        `/maps/${mapId}/changes?limit=${PAGE}` +
          (pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""),
      ),
    getNextPageParam: (last) => (last.length < PAGE ? null : (last.at(-1)?.updated_at ?? null)),
  });
}

export function undoChange(mapId: string, changeId: string) {
  return api<{ revision: number; skipped: number }>(`/maps/${mapId}/changes/${changeId}/undo`, {
    method: "POST",
  });
}

export interface ActivityItem extends MapChange {
  map_id: string;
  map_title: string;
}

/** Recent changes across every map you can open, newest first. */
export function useActivity(othersOnly: boolean) {
  return useInfiniteQuery({
    queryKey: ["activity", othersOnly],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<ActivityItem[]>(
        `/activity?limit=${PAGE}${othersOnly ? "&others_only=true" : ""}` +
          (pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""),
      ),
    getNextPageParam: (last) => (last.length < PAGE ? null : (last.at(-1)?.updated_at ?? null)),
  });
}
