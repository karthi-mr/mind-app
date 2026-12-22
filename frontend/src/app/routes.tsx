import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/AppShell";
import { RequireAuth, RedirectIfAuthed } from "@/components/RequireAuth";
import { ClipPage } from "@/pages/ClipPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { EditorPage } from "@/pages/EditorPage";
import { LoginPage } from "@/pages/LoginPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { PublicMapPage } from "@/pages/PublicMapPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { AdminPage } from "@/pages/AdminPage";
import { WhatsNewPage } from "@/pages/WhatsNewPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<RedirectIfAuthed />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/maps" replace />} />
          <Route path="/maps" element={<DashboardPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/whats-new" element={<WhatsNewPage />} />
          <Route path="/clip" element={<ClipPage />} />
          <Route path="/admin" element={<AdminPage />} />
        </Route>
        <Route path="/maps/:mapId" element={<EditorPage />} />
      </Route>
      <Route path="/s/:token" element={<PublicMapPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
