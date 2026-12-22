/** The bell in the header: mentions, maps shared with you and task reminders, with an unread count. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { AtSign, Bell, CalendarClock, Share2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { notificationHref, useMarkNotificationsRead, useNotifications } from "@/api/notifications";
import { formatTimestamp } from "@/lib/format";

export function NotificationBell({
  className = "btn-ghost relative px-2",
  iconClassName = "h-4 w-4",
  onBrand = false,
}: {
  className?: string;
  iconClassName?: string;
  /** On the gradient header: a white count badge. */
  onBrand?: boolean;
}) {
  const list = useNotifications();
  const markRead = useMarkNotificationsRead();
  const navigate = useNavigate();
  const unread = list.data?.unread ?? 0;
  const items = list.data?.items ?? [];

  return (
    <Menu.Root>
      <Menu.Trigger
        className={className}
        aria-label={unread ? `Notifications (${unread} unread)` : "Notifications"}
        title="Notifications"
      >
        <Bell className={iconClassName} aria-hidden />
        {unread > 0 && (
          <span
            className={`absolute right-0.5 top-0.5 min-w-4 rounded-full px-1 text-center text-[10px] font-bold leading-4 ${
              onBrand ? "bg-white text-brand-700 shadow" : "bg-brand-600 text-white"
            }`}
            aria-hidden
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          className="card z-50 w-96 overflow-hidden p-0 text-sm shadow-lift"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-800">
            <span className="font-medium">Notifications</span>
            {unread > 0 && (
              <Menu.Item
                className="cursor-pointer rounded px-1 text-xs text-brand-700 outline-none hover:underline data-[highlighted]:underline dark:text-brand-300"
                onSelect={(e) => {
                  e.preventDefault(); // keep the list open
                  markRead.mutate(undefined);
                }}
              >
                Mark all read
              </Menu.Item>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-slate-500">
              Nothing yet. You'll hear here when someone mentions you or shares a map with you, and
              when a task is due.
            </p>
          ) : (
            <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {items.map((n) => (
                <Menu.Item
                  key={n.id}
                  className="flex w-full cursor-pointer gap-2.5 px-3 py-2.5 text-left outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800"
                  onSelect={() => {
                    if (!n.read) markRead.mutate([n.id]);
                    navigate(notificationHref(n));
                  }}
                >
                  <span className="mt-0.5 shrink-0 text-slate-400">
                    {n.kind === "mention" ? (
                      <AtSign className="h-4 w-4" aria-hidden />
                    ) : n.kind === "due" ? (
                      <CalendarClock className="h-4 w-4" aria-hidden />
                    ) : (
                      <Share2 className="h-4 w-4" aria-hidden />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-slate-500">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {n.actor_name}
                      </span>{" "}
                      {n.kind === "mention"
                        ? `mentioned you in ${n.map_title}`
                        : n.kind === "due"
                          ? `· a task in ${n.map_title}`
                          : "shared a map with you"}
                    </span>
                    <span className="line-clamp-2 block">{n.text}</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {formatTimestamp(n.created_at)}
                    </span>
                  </span>
                  {!n.read && (
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600">
                      <span className="sr-only">Unread</span>
                    </span>
                  )}
                </Menu.Item>
              ))}
            </div>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
