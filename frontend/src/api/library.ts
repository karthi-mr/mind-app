import { useQuery } from "@tanstack/react-query";
import { migrateSheet } from "@/types/migrations";
import type { TemplateSummary, VersionDetail, VersionSummary } from "@/types/api";
import { api, json } from "./client";

export const versionsKey = (mapId: string) => ["versions", mapId] as const;

export function useVersions(mapId: string, enabled: boolean) {
  return useQuery({
    queryKey: versionsKey(mapId),
    queryFn: () => api<VersionSummary[]>(`/maps/${mapId}/versions`),
    enabled,
  });
}

export async function getVersion(id: string): Promise<VersionDetail> {
  const v = await api<VersionDetail>(`/versions/${id}`);
  return { ...v, sheets: v.sheets.map((s) => ({ ...s, content: migrateSheet(s.content) })) };
}

export function saveVersion(mapId: string, label: string): Promise<VersionSummary> {
  return api(`/maps/${mapId}/versions`, { method: "POST", body: json({ label }) });
}

export function restoreVersion(id: string): Promise<{ revision: number }> {
  return api(`/versions/${id}/restore`, { method: "POST" });
}

export const templatesKey = ["templates"] as const;

export function useTemplates(enabled = true) {
  return useQuery({
    queryKey: templatesKey,
    queryFn: async () =>
      (await api<TemplateSummary[]>("/templates")).map((t) => ({
        ...t,
        preview: migrateSheet(t.preview),
      })),
    enabled,
    staleTime: 60_000,
  });
}

export function saveAsTemplate(
  mapId: string,
  name: string,
  category: string,
  teamId: string | null = null,
) {
  return api<TemplateSummary>("/templates", {
    method: "POST",
    body: json({ map_id: mapId, name, category, team_id: teamId }),
  });
}

export function deleteTemplate(id: string): Promise<void> {
  return api(`/templates/${id}`, { method: "DELETE" });
}
