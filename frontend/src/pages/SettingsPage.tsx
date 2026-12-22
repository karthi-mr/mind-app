/** Account settings: profile, password, sessions, a full download, and deleting the account. */
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  downloadEverything,
  useChangePassword,
  useDeleteAccount,
  useLogoutEverywhere,
  useMe,
  useUpdatePreferences,
  useUpdateProfile,
} from "@/api/auth";
import { AccentPicker } from "@/components/AccentPicker";
import { CalendarFeed } from "@/components/CalendarFeed";
import { ClipperSettings } from "@/components/ClipperSettings";
import { PasskeySettings } from "@/components/PasskeySettings";
import { TwoStepSettings } from "@/components/TwoStepSettings";
import { toast } from "@/components/toastStore";
import type { User } from "@/types/api";
import { saveBlob } from "@/io/download";
import { FormError } from "./AuthLayout";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const id = `settings-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="card p-5">
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      <p className="mb-4 mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mb-3 block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
}

function ReminderToggle({ user }: { user: User }) {
  const update = useUpdatePreferences();
  const on = user.preferences?.task_reminders ?? true;
  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4"
        checked={on}
        disabled={update.isPending}
        onChange={(e) =>
          update.mutate(
            { task_reminders: e.target.checked },
            { onError: (err) => toast(err.message, "error") },
          )
        }
      />
      <span>
        <span className="block font-medium">Task reminders</span>
        <span className="text-slate-500 dark:text-slate-400">
          A reminder when a task on one of your maps (or a map shared with you) is due today or
          overdue.
        </span>
      </span>
    </label>
  );
}

function ProfileForm({ user }: { user: User }) {
  const update = useUpdateProfile();
  const [name, setName] = useState(user.display_name);
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState("");
  const emailChanged = email.trim().toLowerCase() !== user.email;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      {
        display_name: name.trim() || undefined,
        ...(emailChanged ? { email: email.trim(), current_password: password } : {}),
      },
      {
        onSuccess: () => {
          setPassword("");
          toast("Profile saved", "success");
        },
      },
    );
  };
  return (
    <form onSubmit={submit}>
      <FormError message={update.error?.message ?? null} />
      <Field label="Name">
        <input
          className="input"
          required
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="Email">
        <input
          className="input"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      {emailChanged && (
        <Field label="Current password (needed to change your email)">
          <input
            className="input"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      )}
      <button type="submit" className="btn-primary" disabled={update.isPending}>
        {update.isPending ? "Saving…" : "Save profile"}
      </button>
    </form>
  );
}

function PasswordForm() {
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [local, setLocal] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (next !== repeat) return setLocal("The new passwords don't match.");
    setLocal(null);
    change.mutate(
      { current_password: current, new_password: next },
      {
        onSuccess: () => {
          setCurrent("");
          setNext("");
          setRepeat("");
          toast("Password changed. Other devices are signed out.", "success");
        },
      },
    );
  };
  return (
    <form onSubmit={submit}>
      <FormError message={local ?? change.error?.message ?? null} />
      <Field label="Current password">
        <input
          className="input"
          type="password"
          required
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </Field>
      <Field label="New password">
        <input
          className="input"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
      </Field>
      <Field label="Repeat new password">
        <input
          className="input"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
        />
      </Field>
      <button type="submit" className="btn-primary" disabled={change.isPending}>
        {change.isPending ? "Changing…" : "Change password"}
      </button>
    </form>
  );
}

function DeleteAccount() {
  const remove = useDeleteAccount();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [sure, setSure] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    remove.mutate(password, { onSuccess: () => navigate("/login", { replace: true }) });
  };
  return (
    <form onSubmit={submit}>
      <FormError message={remove.error?.message ?? null} />
      <Field label="Password">
        <input
          className="input"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <label className="mb-3 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={sure}
          onChange={(e) => setSure(e.target.checked)}
        />
        I understand this deletes my account, every map and every uploaded file for good.
      </label>
      <button
        type="submit"
        className="btn rounded-lg bg-red-700 px-3 py-2 text-white hover:bg-red-800 disabled:opacity-50"
        disabled={!sure || remove.isPending}
      >
        {remove.isPending ? "Deleting…" : "Delete my account"}
      </button>
    </form>
  );
}

export function SettingsPage() {
  const { data: user } = useMe();
  const everywhere = useLogoutEverywhere();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const download = async () => {
    setExporting(true);
    try {
      const blob = await downloadEverything();
      saveBlob(blob, `mindforge-export-${new Date().toISOString().slice(0, 10)}.zip`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't prepare the download", "error");
    } finally {
      setExporting(false);
    }
  };
  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <ScrollToHash />
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Section
        title="Appearance"
        description="The app's main colour: buttons, highlights and the header. Saved in this browser; map themes don't change."
      >
        <AccentPicker />
      </Section>
      <Section
        title="Notifications"
        description="Reminders appear in the bell at the top of the page."
      >
        {user ? <ReminderToggle user={user} /> : null}
      </Section>
      <Section
        title="Calendar subscription"
        description="A private link that shows every task with a due date in Apple Calendar, Outlook, Google Calendar or any calendar app. It updates by itself."
      >
        <CalendarFeed />
      </Section>
      <Section
        title="Web clipper"
        description="Save any web page's title, link and selected text into a map with one click."
      >
        <ClipperSettings />
      </Section>
      <Section
        title="Profile"
        description="Your name is shown on comments and to people you share maps with."
      >
        {user ? (
          <ProfileForm key={user.id} user={user} />
        ) : (
          <p className="text-sm text-slate-500">Loading…</p>
        )}
      </Section>
      <Section title="Password" description="Changing it signs you out on every other device.">
        <PasswordForm />
      </Section>
      <Section
        title="Two-step sign-in"
        description="Ask for a code from an app on your phone as well as your password, so a stolen password isn't enough."
      >
        <TwoStepSettings />
      </Section>
      <Section
        title="Passkeys"
        description="Sign in with your fingerprint, face or device PIN instead of typing your password."
      >
        <PasskeySettings />
      </Section>
      <Section
        title="Sessions"
        description="Signed in somewhere you shouldn't be? End every session, this one included."
      >
        <button
          type="button"
          className="btn-ghost border border-slate-300 dark:border-slate-700"
          disabled={everywhere.isPending}
          onClick={() =>
            everywhere.mutate(undefined, { onSuccess: () => navigate("/login", { replace: true }) })
          }
        >
          Sign out everywhere
        </button>
      </Section>
      <Section
        title="Your data"
        description="Every map as a MindForge JSON file you can import again, plus every image and attachment, in one zip."
      >
        <button
          type="button"
          className="btn-primary"
          disabled={exporting}
          onClick={() => void download()}
        >
          {exporting ? "Preparing…" : "Download everything"}
        </button>
      </Section>
      <Section title="Delete account" description="Download your data first: this can't be undone.">
        <DeleteAccount />
      </Section>
    </div>
  );
}

/** /settings#settings-… opens with that section in view. */
function ScrollToHash() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.closest("section")?.scrollIntoView({ block: "start" });
  }, []);
  return null;
}
