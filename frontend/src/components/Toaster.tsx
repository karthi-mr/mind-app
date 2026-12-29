import { X } from "lucide-react";
import clsx from "clsx";
import { useToastStore } from "./toastStore";

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === "error" ? "alert" : "status"}
          className={clsx(
            "pointer-events-auto flex max-w-md items-center gap-3 rounded-lg px-4 py-2.5 text-sm shadow-lg",
            t.kind === "error"
              ? "bg-red-600 text-white"
              : "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900",
          )}
        >
          <span>{t.message}</span>
          <button
            type="button"
            className="rounded-sm p-0.5 opacity-70 hover:opacity-100"
            aria-label="Dismiss"
            onClick={() => dismiss(t.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
