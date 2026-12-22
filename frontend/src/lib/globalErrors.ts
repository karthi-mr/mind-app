/**
 * Last-resort handling for promise rejections nobody caught: log them and tell the user
 * once, instead of failing silently. Expected cases are ignored: aborted requests and
 * errors the app already reported (ApiError is shown where it happens).
 */
import { ApiError } from "@/api/client";
import { toast } from "@/components/toastStore";

let lastShown = 0;

export function describeUnhandled(reason: unknown): string | null {
  if (reason instanceof DOMException && reason.name === "AbortError") return null;
  if (reason instanceof ApiError) return null;
  const message = reason instanceof Error ? reason.message : String(reason ?? "");
  return message ? `Something went wrong: ${message}` : "Something went wrong.";
}

export function installGlobalErrorHandlers(): void {
  window.addEventListener("unhandledrejection", (event) => {
    console.error("Unhandled promise rejection", event.reason);
    const message = describeUnhandled(event.reason);
    // At most one toast every 5 s, so a failing loop can't flood the screen.
    if (!message || Date.now() - lastShown < 5000) return;
    lastShown = Date.now();
    toast(message, "error");
  });
}
