/** Create, copy and turn off read-only share links for a map. */
import * as Dialog from "@radix-ui/react-dialog";
import { Check, Code2, Copy, Lock } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ApiError } from "@/api/client";
import {
  type ShareLink,
  embedCode,
  shareState,
  shareUrl,
  useShareActions,
  useShares,
} from "@/api/share";
import { toast } from "@/components/toastStore";
import { formatTimestamp } from "@/lib/format";

const EXPIRY = [
  { days: 0, label: "Never" },
  { days: 1, label: "In 1 day" },
  { days: 7, label: "In 7 days" },
  { days: 30, label: "In 30 days" },
];

interface Props {
  mapId: string;
  /** For the embed code's title. */
  title?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const panel =
  "card fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(94vw,34rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6";

async function copyLink(link: ShareLink): Promise<void> {
  try {
    await navigator.clipboard.writeText(shareUrl(link.token));
    toast("Link copied", "success");
  } catch {
    toast("Link created. Copy it from the list below.", "info");
  }
}

export function ShareDialog({ mapId, title = "Mind map", open, onOpenChange }: Props) {
  const links = useShares(mapId, open);
  const actions = useShareActions(mapId);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [days, setDays] = useState(0);
  const [busy, setBusy] = useState(false);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (usePassword && password.length < 4) {
      toast("Use a password of at least 4 characters", "error");
      return;
    }
    setBusy(true);
    try {
      const link = await actions.create({
        ...(usePassword ? { password } : {}),
        ...(days ? { expires_in_days: days } : {}),
      });
      setPassword("");
      setUsePassword(false);
      await copyLink(link);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't create a link", "error");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    try {
      await actions.revoke(id);
      toast("Link turned off", "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't turn the link off", "error");
    }
  };

  const all = links.data ?? [];
  const active = all.filter((l) => shareState(l) === "active");
  const ended = all.length - active.length;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className={panel}>
          <Dialog.Title className="text-lg font-semibold">Share a read-only link</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Anyone with the link can view every sheet of this map and pan and zoom, but can&apos;t
            edit it. Comments aren&apos;t shown.
          </Dialog.Description>

          <form onSubmit={(e) => void create(e)} className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                Expires
                <select
                  className="input w-auto py-1"
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                >
                  {EXPIRY.map((o) => (
                    <option key={o.days} value={o.days}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={usePassword}
                  onChange={(e) => setUsePassword(e.target.checked)}
                />
                Require a password
              </label>
            </div>
            {usePassword && (
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                aria-label="Link password"
                placeholder="Password for this link"
                maxLength={200}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? "Creating…" : "Create link and copy it"}
            </button>
          </form>

          <h3 className="mt-6 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Active links
          </h3>
          {links.isLoading ? (
            <p className="mt-2 text-sm text-slate-500">Loading…</p>
          ) : active.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No active links.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {active.map((link) => (
                <LinkRow
                  key={link.id}
                  link={link}
                  title={title}
                  onRevoke={() => void revoke(link.id)}
                />
              ))}
            </ul>
          )}
          {ended > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              {ended === 1
                ? "1 earlier link no longer works."
                : `${ended} earlier links no longer work.`}
            </p>
          )}
          <div className="mt-6 flex justify-end">
            <Dialog.Close className="btn-ghost">Done</Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function LinkRow({
  link,
  title,
  onRevoke,
}: {
  link: ShareLink;
  title: string;
  onRevoke: () => void;
}) {
  const [copied, setCopied] = useState<"link" | "embed" | null>(null);
  const url = shareUrl(link.token);
  const copyText = (what: "link" | "embed", text: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(what);
        setTimeout(() => setCopied(null), 1500);
        if (what === "embed") toast("Embed code copied: paste it into a web page.", "info");
      })
      .catch(() => toast("Couldn't copy. Select the link and copy it.", "error"));
  };
  const copy = () => copyText("link", url);
  return (
    <li className="rounded-md border border-slate-200 p-2 dark:border-slate-700">
      <div className="flex items-center gap-2">
        <input
          className="input min-w-0 flex-1 py-1 font-mono text-xs"
          readOnly
          value={url}
          aria-label="Share link"
          onFocus={(e) => e.target.select()}
        />
        <button type="button" className="btn-ghost px-2" aria-label="Copy link" onClick={copy}>
          {copied === "link" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </button>
        <button
          type="button"
          className="btn-ghost px-2"
          aria-label="Copy embed code"
          title={
            link.has_password
              ? "Copy embed code (viewers will need to open the map to enter the password)"
              : "Copy embed code for a web page"
          }
          onClick={() => copyText("embed", embedCode(link.token, title))}
        >
          {copied === "embed" ? <Check className="h-4 w-4" /> : <Code2 className="h-4 w-4" />}
        </button>
        <button type="button" className="btn-ghost px-2 text-red-600" onClick={onRevoke}>
          Turn off
        </button>
      </div>
      <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
        {link.has_password && <Lock className="h-3 w-3" aria-label="Password protected" />}
        Created {formatTimestamp(link.created_at)}
        {link.expires_at ? ` · expires ${formatTimestamp(link.expires_at)}` : " · never expires"}
      </p>
    </li>
  );
}
