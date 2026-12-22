import { useQuery } from "@tanstack/react-query";
import { api } from "./client";

export interface AttachmentInfo {
  id: string;
  map_id: string;
  filename: string;
  mime: string;
  size: number;
  created_at: string;
  url: string;
}

export const attachmentsKey = (mapId: string) => ["attachments", mapId] as const;

export function uploadAttachment(mapId: string, file: File): Promise<AttachmentInfo> {
  const body = new FormData();
  body.append("file", file, file.name);
  return api<AttachmentInfo>(`/maps/${mapId}/attachments`, { method: "POST", body });
}

export function listAttachments(mapId: string): Promise<AttachmentInfo[]> {
  return api<AttachmentInfo[]>(`/maps/${mapId}/attachments`);
}

export function deleteAttachment(id: string): Promise<void> {
  return api<void>(`/attachments/${id}`, { method: "DELETE" });
}

export function useAttachments(mapId: string | null) {
  return useQuery({
    queryKey: attachmentsKey(mapId ?? ""),
    queryFn: () => listAttachments(mapId as string),
    enabled: Boolean(mapId),
  });
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const ACCEPTED_FILES =
  ".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.md,.csv,.json,.zip,.docx,.xlsx,.pptx,.odt,.ods,.odp,.mp3,.mp4,.m4a,.ogg,.wav,.weba,.aac";
