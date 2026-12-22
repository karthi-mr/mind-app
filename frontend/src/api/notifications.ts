/** The notification bell: someone mentioned you, or shared a map with you. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, json } from "./client";

export interface AppNotification {
  id: string;
  kind: "mention" | "shared" | "due";
  map_id: string;
  map_title: string;
  sheet_id: string | null;
  topic_id: string | null;
  actor_name: string;
  text: string;
  created_at: string;
  read: boolean;
}

export interface NotificationList {
  items: AppNotification[];
  unread: number;
}

export const notificationsKey = ["notifications"] as const;

export function useNotifications() {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: () => api<NotificationList>("/notifications"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Mark some notifications read, or all of them when `ids` is left out. */
export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) =>
      api<void>("/notifications/read", { method: "POST", body: json(ids ? { ids } : {}) }),
    onMutate: (ids) => {
      qc.setQueryData<NotificationList>(notificationsKey, (list) => {
        if (!list) return list;
        const hit = (n: AppNotification) => !ids || ids.includes(n.id);
        const marked = list.items.filter((n) => !n.read && hit(n)).length;
        return {
          items: list.items.map((n) => (hit(n) ? { ...n, read: true } : n)),
          unread: ids ? Math.max(0, list.unread - marked) : 0,
        };
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: notificationsKey }),
  });
}

export function notificationHref(n: AppNotification): string {
  if (n.sheet_id && n.topic_id) {
    return `/maps/${n.map_id}?sheet=${n.sheet_id}&topic=${encodeURIComponent(n.topic_id)}`;
  }
  return `/maps/${n.map_id}`;
}
