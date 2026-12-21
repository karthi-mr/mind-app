import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useMe } from "@/api/auth";
import { FullPageSpinner } from "./Spinner";

export function RequireAuth() {
  const { data: user, isLoading } = useMe();
  const location = useLocation();
  if (isLoading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function RedirectIfAuthed() {
  const { data: user, isLoading } = useMe();
  if (isLoading) return <FullPageSpinner />;
  if (user) return <Navigate to="/maps" replace />;
  return <Outlet />;
}
