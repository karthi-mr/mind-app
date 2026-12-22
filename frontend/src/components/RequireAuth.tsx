import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useMe } from "@/api/auth";
import { flushQueuedSaves } from "@/features/editor/offlineSync";
import { usePreferenceSync } from "@/lib/preferenceSync";
import { useDocStore } from "@/store/documentStore";
import { FullPageSpinner } from "./Spinner";

/** Sends saves queued offline (in IndexedDB) once signed in, and again when back online. */
function useFlushOfflineSaves(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    const flush = () => void flushQueuedSaves(useDocStore.getState().sheetId);
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [signedIn]);
}

export function RequireAuth() {
  const { data: user, isLoading } = useMe();
  const location = useLocation();
  useFlushOfflineSaves(!!user);
  usePreferenceSync(user);
  if (isLoading) return <FullPageSpinner />;
  // The part after # matters too: it holds a page saved with the web clipper.
  const from = location.pathname + location.search + location.hash;
  if (!user) return <Navigate to="/login" replace state={{ from }} />;
  return <Outlet />;
}

export function RedirectIfAuthed() {
  const { data: user, isLoading } = useMe();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/maps";
  if (isLoading) return <FullPageSpinner />;
  if (user) return <Navigate to={from} replace />;
  return <Outlet />;
}
