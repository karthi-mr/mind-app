/** The private calendar subscription link (an .ics feed of tasks with due dates). */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";

const feedKey = ["calendar-feed"] as const;

export function feedUrl(token: string): string {
  return `${window.location.origin}/api/calendar/${token}.ics`;
}

export function useCalendarFeed() {
  return useQuery({
    queryKey: feedKey,
    queryFn: () => api<{ token: string | null }>("/calendar/feed"),
  });
}

/** "reset" turns the link on, or swaps its secret; "off" turns it off. */
export function useCalendarFeedAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: "reset" | "off") =>
      action === "reset"
        ? api<{ token: string | null }>("/calendar/feed", { method: "POST" })
        : api<undefined>("/calendar/feed", { method: "DELETE" }).then(() => ({ token: null })),
    onSuccess: (data) => qc.setQueryData(feedKey, data),
  });
}
