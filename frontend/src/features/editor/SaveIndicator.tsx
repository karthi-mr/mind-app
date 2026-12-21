import { AlertTriangle, Check, CloudOff, Loader2 } from "lucide-react";
import type { SaveStatus } from "./saveController";

const LABELS: Record<SaveStatus, string> = {
  idle: "All changes saved",
  pending: "Unsaved changes",
  saving: "Saving…",
  saved: "Saved",
  offline: "Offline – changes queued",
  conflict: "Changed elsewhere",
  error: "Not saved",
};

export function SaveIndicator({ status, error }: { status: SaveStatus; error: string | null }) {
  const icon =
    status === "saving" ? (
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
    ) : status === "offline" ? (
      <CloudOff className="h-3.5 w-3.5" />
    ) : status === "conflict" || status === "error" ? (
      <AlertTriangle className="h-3.5 w-3.5" />
    ) : status === "pending" ? (
      <span className="h-2 w-2 rounded-full bg-amber-400" />
    ) : (
      <Check className="h-3.5 w-3.5" />
    );
  const tone =
    status === "offline" || status === "conflict" || status === "error"
      ? "text-amber-600 dark:text-amber-400"
      : "text-slate-500 dark:text-slate-400";
  return (
    <span
      className={`flex items-center gap-1.5 text-xs ${tone}`}
      role="status"
      aria-live="polite"
      title={error ?? undefined}
      data-status={status}
    >
      {icon}
      {LABELS[status]}
    </span>
  );
}
