/** Administration: server totals and accounts (administrators only). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, json } from "./client";

export interface AdminStats {
  users: number;
  disabled_users: number;
  admins: number;
  maps: number;
  maps_in_trash: number;
  teams: number;
  storage_bytes: number;
}

export interface AdminUser {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
  is_admin: boolean;
  disabled_at: string | null;
  map_count: number;
  storage_bytes: number;
  last_edited_at: string | null;
}

export function useAdminStats() {
  return useQuery({ queryKey: ["admin", "stats"], queryFn: () => api<AdminStats>("/admin/stats") });
}

export interface AdminBackups {
  enabled: boolean;
  every_hours: number;
  keep: number;
  overdue: boolean;
  last_error: string | null;
  items: { name: string; created_at: string; size: number }[];
}

export function useAdminBackups() {
  return useQuery({
    queryKey: ["admin", "backups"],
    queryFn: () => api<AdminBackups>("/admin/backups"),
  });
}

export function useAdminUsers(q: string) {
  return useQuery({
    queryKey: ["admin", "users", q],
    queryFn: () =>
      api<AdminUser[]>(`/admin/users${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
    placeholderData: (previous) => previous,
  });
}

export function useUpdateAdminUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; disabled?: boolean; is_admin?: boolean }) =>
      api<AdminUser>(`/admin/users/${id}`, { method: "PATCH", body: json(patch) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }),
  });
}

/** 1536 → "1.5 KB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = n / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}
