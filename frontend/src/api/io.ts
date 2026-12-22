/** Import a file as a new map, server-side text exports, and map thumbnails. */
import { api } from "./client";
import type { MapSummary } from "@/types/api";

export interface ImportResult {
  map: MapSummary;
  skipped: string[];
}

export const IMPORT_ACCEPT = ".xmind,.mm,.md,.markdown,.opml,.txt,.json";

export function importMap(
  file: File,
  folderId: string | null,
  teamId?: string | null,
): Promise<ImportResult> {
  const body = new FormData();
  body.append("file", file);
  if (folderId) body.append("folder_id", folderId);
  if (teamId) body.append("team_id", teamId);
  return api<ImportResult>("/import", { method: "POST", body });
}

export type TextFormat = "markdown" | "opml" | "text" | "json" | "pptx" | "mermaid" | "docx";

export async function exportText(mapId: string, format: TextFormat): Promise<Blob> {
  const res = await fetch(`/api/maps/${mapId}/export?format=${format}`, {
    credentials: "include",
  });
  if (!res.ok) throw new Error("The export failed. Try again.");
  return res.blob();
}

export function putThumbnail(mapId: string, png: Blob): Promise<void> {
  const body = new FormData();
  body.append("file", png, "thumbnail.png");
  return api<void>(`/maps/${mapId}/thumbnail`, { method: "PUT", body });
}

export const thumbnailUrl = (mapId: string, version: string): string =>
  `/api/maps/${mapId}/thumbnail?v=${encodeURIComponent(version)}`;
