/** Every MindForge version and what it brought, newest first. */
import { Sparkles } from "lucide-react";
import { useEffect } from "react";
import { APP_VERSION, RELEASES, markReleasesSeen } from "@/features/whatsnew/releases";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeZone: "UTC" });

export function WhatsNewPage() {
  useEffect(() => {
    markReleasesSeen();
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="flex items-center gap-2 text-2xl font-semibold">
        <Sparkles className="h-6 w-6 text-brand-600" aria-hidden />
        What's new
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        You're on MindForge <strong className="font-semibold">{APP_VERSION}</strong>. Every change
        gets a new version, listed here newest first.
      </p>
      <ol className="mt-6 space-y-4" aria-label="Versions">
        {RELEASES.map((r, i) => (
          <li key={r.version}>
            <article className="card p-5" aria-labelledby={`release-${r.version}`}>
              <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id={`release-${r.version}`} className="text-lg font-semibold">
                  {r.version}
                  <span className="sr-only">: </span>
                  <span className="ml-2 font-medium text-slate-700 dark:text-slate-200">
                    {r.title}
                  </span>
                </h2>
                {i === 0 && (
                  <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-800 dark:bg-brand-900 dark:text-brand-100">
                    Current
                  </span>
                )}
                {r.phase && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {r.phase}
                  </span>
                )}
                <time dateTime={r.date} className="ml-auto text-xs text-slate-500">
                  {dateFormat.format(new Date(`${r.date}T00:00:00Z`))}
                </time>
              </header>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-300">
                {r.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </article>
          </li>
        ))}
      </ol>
    </div>
  );
}
