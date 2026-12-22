/** Settings: the private calendar link (an .ics feed of every task with a due date). */
import { Copy, RefreshCw } from "lucide-react";
import { useState } from "react";
import { feedUrl, useCalendarFeed, useCalendarFeedAction } from "@/api/calendar";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";

export function CalendarFeed() {
  const feed = useCalendarFeed();
  const action = useCalendarFeedAction();
  const [confirm, setConfirm] = useState<"reset" | "off" | null>(null);
  const token = feed.data?.token ?? null;
  const url = token ? feedUrl(token) : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Calendar link copied");
    } catch {
      toast("Couldn't copy: select the link and copy it yourself", "error");
    }
  };
  const run = (what: "reset" | "off") =>
    action.mutate(what, {
      onSuccess: () =>
        toast(what === "off" ? "Calendar link turned off" : token ? "New link made" : "Link ready"),
      onError: (e) => toast(e.message, "error"),
    });

  if (feed.isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <div className="space-y-3">
      {token ? (
        <>
          <div className="flex gap-2">
            <input
              className="input min-w-0 flex-1 font-mono text-xs"
              readOnly
              value={url}
              aria-label="Calendar link"
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" className="btn-primary shrink-0" onClick={() => void copy()}>
              <Copy className="h-4 w-4" /> Copy
            </button>
          </div>
          <p className="text-xs text-slate-500">
            In your calendar app choose “Add calendar from URL” (or “New calendar subscription”) and
            paste the link. Calendar apps on the internet, such as Google Calendar, can only reach
            it if MindForge is reachable from the internet. Anyone with the link can read your task
            titles.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-ghost border border-slate-300 dark:border-slate-700"
              disabled={action.isPending}
              onClick={() => setConfirm("reset")}
            >
              <RefreshCw className="h-4 w-4" /> Make a new link
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={action.isPending}
              onClick={() => setConfirm("off")}
            >
              Turn off
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="btn-primary"
          disabled={action.isPending}
          onClick={() => run("reset")}
        >
          Get a calendar link
        </button>
      )}
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === "off" ? "Turn off the calendar link?" : "Make a new calendar link?"}
        description={
          confirm === "off"
            ? "Calendars subscribed to it stop updating."
            : "The current link stops working; calendars subscribed to it need the new one."
        }
        confirmLabel={confirm === "off" ? "Turn off" : "Make a new link"}
        onConfirm={() => {
          if (confirm) run(confirm);
        }}
      />
    </div>
  );
}
