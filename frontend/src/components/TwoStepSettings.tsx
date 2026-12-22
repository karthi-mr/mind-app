/** Settings → Two-step sign-in: set it up, replace recovery codes, turn it off. */
import { type FormEvent, useState } from "react";
import { useTwoStep, useTwoStepActions } from "@/api/auth";
import { toast } from "@/components/toastStore";
import { copyText } from "@/features/editor/topicLink";
import { saveBlob } from "@/io/download";
import { FormError } from "@/pages/AuthLayout";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="mb-3 block text-sm">
      <span className="mb-1 block font-medium">Your password</span>
      <input
        className="input"
        type="password"
        required
        autoComplete="current-password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function CodeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="mb-3 block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input
        className="input"
        required
        maxLength={20}
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join("\n");
  return (
    <div>
      <p role="status" className="mb-3 text-sm">
        <strong>Save these recovery codes now.</strong> They aren&apos;t shown again. Each one signs
        you in once if you lose your phone.
      </p>
      <ul
        aria-label="Recovery codes"
        className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1 rounded-xl bg-slate-100 p-4 font-mono text-sm dark:bg-white/5"
      >
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-ghost border border-slate-300 dark:border-slate-700"
          onClick={() =>
            void copyText(text).then((ok) =>
              ok ? toast("Recovery codes copied", "success") : toast("Couldn't copy", "error"),
            )
          }
        >
          Copy
        </button>
        <button
          type="button"
          className="btn-ghost border border-slate-300 dark:border-slate-700"
          onClick={() =>
            saveBlob(
              new Blob([`MindForge recovery codes\n\n${text}\n`], { type: "text/plain" }),
              "mindforge-recovery-codes.txt",
            )
          }
        >
          Download
        </button>
        <button type="button" className="btn-primary" onClick={onDone}>
          I&apos;ve saved them
        </button>
      </div>
    </div>
  );
}

type Mode = "idle" | "start" | "scan" | "codes" | "new-codes" | "off";

export function TwoStepSettings() {
  const status = useTwoStep();
  const { setup, enable, newCodes, disable } = useTwoStepActions();
  const [mode, setMode] = useState<Mode>("idle");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[]>([]);

  const go = (next: Mode) => {
    setMode(next);
    setPassword("");
    setCode("");
    for (const m of [enable, newCodes, disable]) m.reset();
    if (next !== "scan") setup.reset();
    if (next !== "codes") setCodes([]);
  };
  const showCodes = (r: { recovery_codes: string[] }) => {
    go("codes");
    setCodes(r.recovery_codes);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clear = { onError: () => setCode("") };
    if (mode === "start") setup.mutate(password, { onSuccess: () => go("scan") });
    else if (mode === "scan") enable.mutate(code, { onSuccess: showCodes, ...clear });
    else if (mode === "new-codes")
      newCodes.mutate({ password, code }, { onSuccess: showCodes, ...clear });
    else if (mode === "off")
      disable.mutate(
        { password, code },
        {
          onSuccess: () => {
            go("idle");
            toast("Two-step sign-in is off", "success");
          },
          ...clear,
        },
      );
  };

  if (status.isError) return <FormError message={status.error.message} />;
  if (!status.data) return <p className="text-sm text-slate-500">Loading…</p>;

  if (mode === "codes") return <RecoveryCodes codes={codes} onDone={() => go("idle")} />;

  const cancel = (
    <button type="button" className="btn-ghost" onClick={() => go("idle")}>
      Cancel
    </button>
  );

  if (mode === "idle") {
    const { enabled_at, recovery_codes_left: left } = status.data;
    if (!enabled_at) {
      return (
        <button type="button" className="btn-primary" onClick={() => go("start")}>
          Set up
        </button>
      );
    }
    return (
      <div>
        <p className="mb-3 text-sm">
          <strong>On</strong> since {dateFormat.format(new Date(enabled_at))}.{" "}
          <span className={left <= 2 ? "font-medium text-amber-700 dark:text-amber-300" : ""}>
            {left} recovery code{left === 1 ? "" : "s"} left.
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-ghost border border-slate-300 dark:border-slate-700"
            onClick={() => go("new-codes")}
          >
            New recovery codes
          </button>
          <button
            type="button"
            className="btn-ghost border border-slate-300 dark:border-slate-700"
            onClick={() => go("off")}
          >
            Turn off
          </button>
        </div>
      </div>
    );
  }

  const error = { start: setup, scan: enable, "new-codes": newCodes, off: disable }[mode].error;
  const busy = setup.isPending || enable.isPending || newCodes.isPending || disable.isPending;
  return (
    <form onSubmit={submit}>
      <FormError message={error?.message ?? null} />
      {mode === "scan" && setup.data ? (
        <>
          <p className="mb-3 text-sm">
            Scan this with an authenticator app (for example Google Authenticator, 1Password or
            Apple Passwords), then type the 6-digit code it shows. Turning this on signs you out on
            your other devices.
          </p>
          <img
            src={setup.data.qr}
            alt="QR code for your authenticator app"
            className="mb-3 h-48 w-48 rounded-xl bg-white p-1"
          />
          <p className="mb-3 text-sm text-slate-500">
            Can&apos;t scan it? Enter this key instead:{" "}
            <code className="break-all font-mono text-slate-800 dark:text-slate-200">
              {setup.data.secret.match(/.{1,4}/g)?.join(" ")}
            </code>
          </p>
          <CodeField label="6-digit code" value={code} onChange={setCode} />
        </>
      ) : (
        <PasswordField value={password} onChange={setPassword} />
      )}
      {(mode === "new-codes" || mode === "off") && (
        <CodeField label="Code from your app, or a recovery code" value={code} onChange={setCode} />
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy
            ? "Checking…"
            : {
                start: "Continue",
                scan: "Turn on",
                "new-codes": "Make new codes",
                off: "Turn off",
              }[mode]}
        </button>
        {cancel}
      </div>
    </form>
  );
}
