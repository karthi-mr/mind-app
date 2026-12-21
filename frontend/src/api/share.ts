/** Share links (owner side) and the public read-only viewer's requests. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, json } from "./client";
import type { SheetContent } from "@/types/sheet";

export interface ShareLink {
  id: string;
  token: string;
  has_password: boolean;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface NewShare {
  password?: string;
  expires_in_days?: number;
}

export const sharesKey = (mapId: string) => ["shares", mapId] as const;

export function useShares(mapId: string, enabled = true) {
  return useQuery({
    queryKey: sharesKey(mapId),
    queryFn: () => api<ShareLink[]>(`/maps/${mapId}/shares`),
    enabled,
  });
}

export function useShareActions(mapId: string) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: sharesKey(mapId) });
  return {
    create: async (body: NewShare) => {
      const link = await api<ShareLink>(`/maps/${mapId}/shares`, {
        method: "POST",
        body: json(body),
      });
      await refresh();
      return link;
    },
    revoke: async (id: string) => {
      await api<ShareLink>(`/shares/${id}`, { method: "DELETE" });
      await refresh();
    },
  };
}

export const shareUrl = (token: string): string => `${window.location.origin}/s/${token}`;

/** A link works until it is revoked or its expiry passes. */
export function shareState(link: ShareLink, now = Date.now()): "active" | "revoked" | "expired" {
  if (link.revoked_at) return "revoked";
  if (link.expires_at && Date.parse(link.expires_at) <= now) return "expired";
  return "active";
}

// ---- public viewer (no account; plain fetch so a 401 never triggers a session refresh) ----

export interface PublicMap {
  title: string;
  updated_at: string;
  sheets: { id: string; title: string; content: SheetContent }[];
}

async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/public/${path}`, { ...init, credentials: "include" });
  if (!res.ok) {
    let code = "error";
    let message = res.statusText;
    try {
      const body = (await res.json()) as { error?: { code?: string; message?: string } };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, code, message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const getPublicMap = (token: string) => publicRequest<PublicMap>(encodeURIComponent(token));

export const unlockPublicMap = (token: string, password: string) =>
  publicRequest<void>(`${encodeURIComponent(token)}/unlock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
