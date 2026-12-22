import * as Menu from "@radix-ui/react-dropdown-menu";
import { Lightbulb, LogOut, MonitorDown, Search, Settings, Sparkles } from "lucide-react";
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
      <header className="flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
        <Link
          to="/maps"
          className="flex items-center gap-2 font-semibold"
          aria-label="MindForge home"
        >
          <Logo />
          <span>MindForge</span>
        </Link>
        <div className="flex-1" />
        <button
          type="button"
          className="btn-ghost hidden gap-2 border border-slate-200 px-3 text-sm text-slate-500 sm:flex dark:border-slate-700 dark:text-slate-400"
          onClick={() => usePaletteStore.getState().setOpen(true)}
          aria-label="Command palette"
          title={`Find commands, maps and topics (${formatCombo("Mod+P")})`}
        >
          <Search className="h-4 w-4" aria-hidden /> Search or run a command…
          <kbd className="text-xs">{formatCombo("Mod+P")}</kbd>
        </button>
        <button
          type="button"
          className="btn-ghost px-2"
          onClick={() => usePaletteStore.getState().openCapture()}
          aria-label="Quick capture"
          title="Quick capture: add ideas to a map without opening it"
        >
          <Lightbulb className="h-4 w-4" aria-hidden />
        </button>
        <NotificationBell />
        <ThemeMenu />
        <Menu.Root>
          <Menu.Trigger
            className="relative flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700 dark:bg-brand-900 dark:text-brand-100"
            aria-label={unseen ? "Account menu (what's new)" : "Account menu"}
          >
            {user?.display_name.slice(0, 1).toUpperCase() ?? "?"}
            {unseen && (
              <span
                className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-600 dark:border-slate-900"
                aria-hidden
              />
            )}
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              align="end"
              sideOffset={6}
              className="card z-50 min-w-48 p-1 text-sm shadow-lg"
            >
              <div className="px-3 py-2">
                <div className="font-medium">{user?.display_name}</div>
                <div className="text-xs text-slate-500">{user?.email}</div>
              </div>
              <Menu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-800" />
              <Menu.Item
                onSelect={() => navigate("/settings")}
                className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800"
              >
                <Settings className="h-4 w-4" /> Settings
              </Menu.Item>
              <Menu.Item
                onSelect={() => navigate("/whats-new")}
                className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800"
              >
                <Sparkles className="h-4 w-4" /> What's new
                <span className="ml-auto pl-3 text-xs text-slate-500">
                  {unseen && <span className="sr-only">new, </span>}v{APP_VERSION}
                </span>
              </Menu.Item>
              {canInstall && (
                <Menu.Item
                  onSelect={() => void promptInstall()}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800"
                >
                  <MonitorDown className="h-4 w-4" /> Install MindForge
                </Menu.Item>
              )}
              <Menu.Item
                onSelect={onLogout}
                className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800"
              >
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
