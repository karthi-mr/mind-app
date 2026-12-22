import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  Lightbulb,
  LogOut,
  MonitorDown,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { useLogout, useMe } from "@/api/auth";
import { usePaletteStore } from "@/features/palette/paletteStore";
import { APP_VERSION, RELEASES_SEEN_EVENT, hasUnseenRelease } from "@/features/whatsnew/releases";
import { formatCombo } from "@/hooks/hotkeys";
import { promptInstall, useCanInstall } from "@/lib/pwa";
import { Logo } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { ThemeMenu } from "./ThemeMenu";

export function AppShell() {
  const { data: user } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const canInstall = useCanInstall();
  // A dot on the account menu until What's new has been opened for this version.
  const [unseen, setUnseen] = useState(hasUnseenRelease);
  useEffect(() => {
    const seen = () => setUnseen(false);
    window.addEventListener(RELEASES_SEEN_EVENT, seen);
    return () => window.removeEventListener(RELEASES_SEEN_EVENT, seen);
  }, []);

  const onLogout = () => logout.mutate(undefined, { onSettled: () => navigate("/login") });

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 flex h-16 items-center gap-2 bg-brand-gradient px-4 text-white shadow-lg shadow-slate-900/10 sm:px-6 dark:bg-brand-gradient-dark">
        <Link
          to="/maps"
          className="mr-2 flex items-center gap-2.5 rounded-xl text-lg font-extrabold tracking-tight"
          aria-label="MindForge home"
        >
          <Logo size={32} inverse />
          <span>MindForge</span>
        </Link>
        <div className="flex-1" />
        <button
          type="button"
          className="hidden h-10 w-72 items-center gap-2 rounded-full bg-white/15 px-4 text-sm text-white/90 ring-1 ring-inset ring-white/25 transition hover:bg-white/25 md:flex"
          onClick={() => usePaletteStore.getState().setOpen(true)}
          aria-label="Command palette"
          title={`Find commands, maps and topics (${formatCombo("Mod+P")})`}
        >
          <Search className="h-4 w-4" aria-hidden />
          <span className="flex-1 text-left">Search or run a command…</span>
          <kbd className="rounded-md bg-white/20 px-1.5 py-0.5 font-sans text-xs">
            {formatCombo("Mod+P")}
          </kbd>
        </button>
        <button
          type="button"
          className="btn-on-brand"
          onClick={() => usePaletteStore.getState().openCapture()}
          aria-label="Quick capture"
          title="Quick capture: add ideas to a map without opening it"
        >
          <Lightbulb className="h-[18px] w-[18px]" aria-hidden />
        </button>
        <NotificationBell
          className="btn-on-brand relative"
          iconClassName="h-[18px] w-[18px]"
          onBrand
        />
        <ThemeMenu className="btn-on-brand" iconClassName="h-[18px] w-[18px]" />
        <Menu.Root>
          <Menu.Trigger
            className="relative ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-700 shadow-md ring-2 ring-white/40 transition hover:scale-105"
            aria-label={unseen ? "Account menu (what's new)" : "Account menu"}
          >
            {user?.display_name.slice(0, 1).toUpperCase() ?? "?"}
            {unseen && (
              <span
                className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-amber-400"
                aria-hidden
              />
            )}
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              align="end"
              sideOffset={6}
              className="card z-50 min-w-56 p-1.5 text-sm shadow-lift"
            >
              <div className="px-3 py-2">
                <div className="font-semibold">{user?.display_name}</div>
                <div className="text-xs text-slate-500">{user?.email}</div>
              </div>
              <Menu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-800" />
              <Menu.Item onSelect={() => navigate("/settings")} className="menu-item">
                <Settings className="h-4 w-4" /> Settings
              </Menu.Item>
              {user?.is_admin && (
                <Menu.Item onSelect={() => navigate("/admin")} className="menu-item">
                  <ShieldCheck className="h-4 w-4" /> Administration
                </Menu.Item>
              )}
              <Menu.Item onSelect={() => navigate("/whats-new")} className="menu-item">
                <Sparkles className="h-4 w-4" /> What's new
                <span className="ml-auto pl-3 text-xs text-slate-500">
                  {unseen && <span className="sr-only">new, </span>}v{APP_VERSION}
                </span>
              </Menu.Item>
              {canInstall && (
                <Menu.Item onSelect={() => void promptInstall()} className="menu-item">
                  <MonitorDown className="h-4 w-4" /> Install MindForge
                </Menu.Item>
              )}
              <Menu.Item onSelect={onLogout} className="menu-item">
                <LogOut className="h-4 w-4" /> Sign out
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
