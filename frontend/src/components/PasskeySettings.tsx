/** Settings → Passkeys: add this device's fingerprint, face or PIN, and remove old ones. */
import { KeyRound, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { type PasskeyInfo, useAddPasskey, usePasskeys, useRemovePasskey } from "@/api/passkeys";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import { passkeyError, passkeyProblem } from "@/lib/webauthn";
import { FormError } from "@/pages/AuthLayout";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function PasskeySettings() {
  const list = usePasskeys();
  const add = useAddPasskey();
  const remove = useRemovePasskey();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [removing, setRemoving] = useState<PasskeyInfo | null>(null);
  const problem = passkeyProblem();

  const close = () => {
    setAdding(false);
    setName("");
    setPassword("");
    add.reset();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate(
      { password, name: name.trim() || "Passkey" },
      {
        onSuccess: () => {
          close();
          toast("Passkey added. You can sign in with it now.", "success");
        },
      },
    );
  };

  return (
    <div className="space-y-4">
      {!!list.data?.length && (
        <ul className="space-y-2" aria-label="Your passkeys">
          {list.data.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700"
            >
              <KeyRound className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{p.name}</div>
                <div className="text-xs text-slate-500">
                  Added {dateFormat.format(new Date(p.created_at))}
                  {p.last_used_at
                    ? ` · last used ${dateFormat.format(new Date(p.last_used_at))}`
                    : " · not used yet"}
                </div>
              </div>
              <button
                type="button"
                className="btn-ghost p-1.5"
                aria-label={`Remove ${p.name}`}
                onClick={() => setRemoving(p)}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {problem ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">{problem}</p>
      ) : adding ? (
        <form onSubmit={submit} className="space-y-3">
          <FormError message={add.error ? passkeyError(add.error) : null} />
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Name</span>
            <input
              className="input"
              maxLength={60}
              placeholder="My laptop"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Your password</span>
            <input
              className="input"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={add.isPending || !password}>
              {add.isPending ? "Waiting for your device…" : "Continue"}
            </button>
            <button type="button" className="btn-ghost" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn-primary" onClick={() => setAdding(true)}>
          <KeyRound className="h-4 w-4" /> Add a passkey
        </button>
      )}
      <p className="text-xs text-slate-500">
        Your password keeps working. Changing it doesn&apos;t remove passkeys: remove any you no
        longer trust here.
      </p>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove “${removing?.name ?? ""}”?`}
        description="It can't be used to sign in any more. You can add it again later."
        confirmLabel="Remove"
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSuccess: () => toast("Passkey removed"),
            onError: (e) => toast(e.message, "error"),
          });
          setRemoving(null);
        }}
      />
    </div>
  );
}
