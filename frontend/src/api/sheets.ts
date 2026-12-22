import type { SheetContent, SheetResponse, SheetSummary } from "@/types/sheet";
import { migrateSheet } from "@/types/migrations";
import { api, json } from "./client";

export function listSheets(mapId: string): Promise<SheetSummary[]> {
  return api<SheetSummary[]>(`/maps/${mapId}/sheets`);
}

export async function getSheet(sheetId: string): Promise<SheetResponse> {
  const res = await api<SheetResponse>(`/sheets/${sheetId}`);
  return { ...res, content: migrateSheet(res.content) };
}

export function saveSheet(
  sheetId: string,
  content: SheetContent,
  revision: number,
  /** This tab's live client id, so others are told about the save but not this tab. */
  liveClient?: string | null,
): Promise<{ revision: number; updated_at: string }> {
  return api(`/sheets/${sheetId}`, {
    method: "PUT",
    body: json({ content, revision }),
    headers: liveClient ? { "X-Live-Client": liveClient } : undefined,
  });
}

export function createSheet(mapId: string, title?: string): Promise<SheetSummary> {
  return api(`/maps/${mapId}/sheets`, { method: "POST", body: json(title ? { title } : {}) });
}

export function renameSheet(sheetId: string, title: string): Promise<SheetSummary> {
  return api(`/sheets/${sheetId}`, { method: "PATCH", body: json({ title }) });
}

export function duplicateSheet(sheetId: string): Promise<SheetSummary> {
  return api(`/sheets/${sheetId}/duplicate`, { method: "POST" });
}

export function deleteSheet(sheetId: string): Promise<void> {
  return api(`/sheets/${sheetId}`, { method: "DELETE" });
}

export function reorderSheets(mapId: string, ids: string[]): Promise<SheetSummary[]> {
  return api(`/maps/${mapId}/sheets/order`, { method: "PUT", body: json({ ids }) });
}
