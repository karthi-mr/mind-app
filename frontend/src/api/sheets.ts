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
): Promise<{ revision: number; updated_at: string }> {
  return api(`/sheets/${sheetId}`, { method: "PUT", body: json({ content, revision }) });
}
