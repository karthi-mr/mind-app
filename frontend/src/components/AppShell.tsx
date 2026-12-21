import * as Menu from "@radix-ui/react-dropdown-menu";
import { LogOut, Moon, Sun } from "lucide-react";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { useLogout, useMe } from "@/api/auth";
import { useUiStore } from "@/store/uiStore";
import { Logo } from "./Logo";

export function AppShell() {
  const { data: user } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const { colorMode, toggleColorMode } = useUiStore();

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
          className="btn-ghost"
          onClick={toggleColorMode}
          aria-label={colorMode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {colorMode === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <Menu.Root>
          <Menu.Trigger
            className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700 dark:bg-brand-900 dark:text-brand-100"
            aria-label="Account menu"
          >
            {user?.display_name.slice(0, 1).toUpperCase() ?? "?"}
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
