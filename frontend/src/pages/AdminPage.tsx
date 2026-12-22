/** Administration: totals for the server, and every account with a way to disable it. */
import { Database, FileStack, Search, ShieldCheck, Trash2, UserX, Users } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  type AdminUser,
  formatBytes,
  useAdminBackups,
  useAdminStats,
  useAdminUsers,
  useUpdateAdminUser,
} from "@/api/admin";
import { useMe } from "@/api/auth";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">
        {icon}
      </span>
      <div>
        <div className="text-xl font-bold">{value}</div>
        <div className="text-xs text-slate-500">{label}</div>
      </div>
    </div>
  );
}

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function Backups() {
  const { data, isError } = useAdminBackups();
  const latest = data?.items[0];
  const every =
    data?.every_hours === 24
      ? "every day"
      : `every ${data?.every_hours} hour${data?.every_hours === 1 ? "" : "s"}`;
  return (
    <section aria-labelledby="admin-backups" className="card p-4">
      <h2 id="admin-backups" className="text-base font-semibold">
        Backups
      </h2>
      {isError && <p className="mt-1 text-sm text-red-600">Couldn&apos;t check the backups.</p>}
      {data && !data.enabled && (
        <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
          Automatic backups are off. Set BACKUP_EVERY_HOURS in .env to turn them on.
        </p>
      )}
      {data?.enabled && (
        <p className="mt-1 text-sm text-slate-500">
          The database and every uploaded file are saved {every} to the backups/auto folder on the
          server; the latest {data.keep} are kept. The README explains how to restore one.
        </p>
      )}
      {data?.enabled && (data.overdue || data.last_error) && (
        <p
          role="alert"
          className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200"
        >
          {data.last_error
            ? `The last backup failed: ${data.last_error}.`
            : latest
              ? "No backup has been made for a while."
              : "No backup has been made yet."}{" "}
          If this doesn&apos;t clear up by itself, look at the backup service&apos;s logs.
        </p>
      )}
      {latest && (
        <p className="mt-3 text-sm">
          <span className="font-semibold">Latest:</span>{" "}
          {timeFormat.format(new Date(latest.created_at))} · {formatBytes(latest.size)}
        </p>
      )}
      {data && data.items.length > 1 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-medium">All {data.items.length} backups</summary>
          <ul className="mt-2 space-y-1">
            {data.items.map((b) => (
              <li key={b.name} className="flex flex-wrap gap-x-3">
                <span>{timeFormat.format(new Date(b.created_at))}</span>
                <span className="tabular-nums text-slate-500">{formatBytes(b.size)}</span>
                <span className="break-all font-mono text-xs text-slate-500">{b.name}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

type Pending = { user: AdminUser; change: "disable" | "enable" | "grant" | "revoke" };

const CONFIRM: Record<Pending["change"], { title: string; text: string; label: string }> = {
  disable: {
    title: "Disable this account?",
    text: "They're signed out everywhere at once and can't sign in again until you enable the account. Their maps stay as they are.",
    label: "Disable account",
  },
  enable: { title: "Enable this account?", text: "They can sign in again.", label: "Enable" },
  grant: {
    title: "Make them an administrator?",
    text: "They'll see this page and can disable accounts, yours included.",
    label: "Make administrator",
  },
  revoke: {
    title: "Remove administrator?",
    text: "They lose access to this page.",
    label: "Remove administrator",
  },
};

export function AdminPage() {
  const me = useMe();
  const [q, setQ] = useState("");
  const stats = useAdminStats();
  const users = useAdminUsers(q);
  const update = useUpdateAdminUser();
  const [pending, setPending] = useState<Pending | null>(null);

  if (me.data && !me.data.is_admin) return <Navigate to="/maps" replace />;

  const apply = async () => {
    if (!pending) return;
    const { user, change } = pending;
    const patch =
      change === "disable" || change === "enable"
        ? { disabled: change === "disable" }
        : { is_admin: change === "grant" };
    try {
      await update.mutateAsync({ id: user.id, ...patch });
      toast(`${user.display_name}: ${CONFIRM[change].label.toLowerCase()} done`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't change the account", "error");
    }
  };

  const s = stats.data;
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div>
        <h1 className="flex items-center gap-3 text-4xl font-extrabold tracking-tight">
          <ShieldCheck className="h-8 w-8 text-brand-500" aria-hidden />
          <span className="text-brand-gradient pb-1">Administration</span>
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Accounts on this server and how much they store. You see totals only, never anyone&apos;s
          maps.
        </p>
      </div>
      <section aria-label="Totals" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          icon={<Users className="h-5 w-5" />}
          label={s ? `accounts · ${s.disabled_users} disabled` : "accounts"}
          value={s ? String(s.users) : "…"}
        />
        <Stat
          icon={<FileStack className="h-5 w-5" />}
          label={s ? `maps · ${s.teams} team${s.teams === 1 ? "" : "s"}` : "maps"}
          value={s ? String(s.maps) : "…"}
        />
        <Stat
          icon={<Trash2 className="h-5 w-5" />}
          label="maps in trash"
          value={s ? String(s.maps_in_trash) : "…"}
        />
        <Stat
          icon={<Database className="h-5 w-5" />}
          label="images and attachments"
          value={s ? formatBytes(s.storage_bytes) : "…"}
        />
      </section>

      <Backups />

      <section aria-labelledby="admin-accounts" className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <h2 id="admin-accounts" className="mr-auto text-base font-semibold">
            Accounts
          </h2>
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="input w-64 pl-9"
              placeholder="Search name or email"
              aria-label="Search accounts"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 font-semibold">Account</th>
                <th className="px-4 py-2 font-semibold">Joined</th>
                <th className="px-4 py-2 text-right font-semibold">Maps</th>
                <th className="px-4 py-2 text-right font-semibold">Storage</th>
                <th className="px-4 py-2 font-semibold">Last edit</th>
                <th className="px-4 py-2 font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {users.data?.map((u) => {
                const self = u.id === me.data?.id;
                return (
                  <tr key={u.id} className={u.disabled_at ? "opacity-60" : undefined}>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap items-center gap-2 font-medium">
                        {u.display_name}
                        {u.is_admin && (
                          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">
                            Admin
                          </span>
                        )}
                        {u.disabled_at && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">
                            Disabled
                          </span>
                        )}
                        {self && <span className="text-xs text-slate-500">(you)</span>}
                      </div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2">
                      {dateFormat.format(new Date(u.created_at))}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{u.map_count}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatBytes(u.storage_bytes)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2">
                      {u.last_edited_at ? dateFormat.format(new Date(u.last_edited_at)) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right">
                      {!self && (
                        <div className="flex justify-end gap-1">
                          <button
                            className="btn-ghost px-2 py-1 text-xs"
                            onClick={() =>
                              setPending({ user: u, change: u.is_admin ? "revoke" : "grant" })
                            }
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {u.is_admin ? "Remove admin" : "Make admin"}
                          </button>
                          <button
                            className="btn-ghost px-2 py-1 text-xs"
                            aria-label={`${u.disabled_at ? "Enable" : "Disable"} ${u.email}`}
                            onClick={() =>
                              setPending({ user: u, change: u.disabled_at ? "enable" : "disable" })
                            }
                          >
                            <UserX className="h-3.5 w-3.5" />
                            {u.disabled_at ? "Enable" : "Disable"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {users.data?.length === 0 && (
            <p className="p-4 text-sm text-slate-500">No account matches “{q}”.</p>
          )}
          {users.isError && (
            <p role="alert" className="p-4 text-sm text-red-600">
              {users.error.message}
            </p>
          )}
        </div>
      </section>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending ? CONFIRM[pending.change].title : ""}
        description={
          pending
            ? `${pending.user.display_name} (${pending.user.email}). ${CONFIRM[pending.change].text}`
            : ""
        }
        confirmLabel={pending ? CONFIRM[pending.change].label : ""}
        onConfirm={apply}
      />
    </div>
  );
}
