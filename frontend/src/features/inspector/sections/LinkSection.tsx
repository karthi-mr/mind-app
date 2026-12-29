import { ExternalLink, Link2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useMaps } from "@/api/maps";
import { runCommand } from "@/features/editor/commands";
import { followLink } from "@/features/editor/contentActions";
import { useSheetNav } from "@/features/editor/sheetNav";
import { normalizeUrl, setHyperlink } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import type { Hyperlink, SheetContent, Topic } from "@/types/sheet";
import { edit, fieldClass } from "../inspectorState";
import { Section, SmallButton } from "../shared";

type Kind = Hyperlink["kind"];

const KINDS: { id: Kind; label: string }[] = [
  { id: "url", label: "Web" },
  { id: "topic", label: "Topic" },
  { id: "sheet", label: "Sheet" },
  { id: "map", label: "Map" },
];

export function LinkSection({ sheet, topic }: { sheet: SheetContent; topic: Topic }) {
  const link = topic.hyperlink;
  const [kind, setKind] = useState<Kind>(link?.kind ?? "url");
  const [url, setUrl] = useState(link?.kind === "url" ? link.target : "");
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const mapId = useDocStore((s) => s.mapId);
  const maps = useMaps({ view: "active", sort: "title_asc", q: "" });
  const sheets = useSheetNav((s) => s.sheets);
  const currentSheet = useSheetNav((s) => s.currentId);

  useEffect(() => {
    setKind(link?.kind ?? "url");
    setUrl(link?.kind === "url" ? link.target : "");
    setError(null);
  }, [link, topic.id]);

  const topics = useMemo(
    () =>
      Object.values(sheet.topics)
        .filter((t) => t.id !== topic.id)
        .map((t) => ({ id: t.id, title: t.title.trim() || "(empty topic)" }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [sheet, topic.id],
  );

  const save = (next: Hyperlink | null) =>
    edit(next ? "Set link" : "Remove link", (d) => setHyperlink(d, topic.id, next));

  const saveUrl = () => {
    if (!url.trim()) {
      if (link?.kind === "url") save(null);
      return;
    }
    const safe = normalizeUrl(url);
    if (!safe) {
      setError("Use a web address (https://…) or an email address.");
      return;
    }
    setError(null);
    setUrl(safe);
    if (link?.kind !== "url" || link.target !== safe) save({ kind: "url", target: safe });
  };

  return (
    <Section
      id="link"
      title="Link"
      action={
        <div className="flex gap-0.5">
          <SmallButton
            aria-label="Copy link to this topic"
            title="Copy link to this topic (⌘⌥K): opening it zooms to the topic"
            onClick={() => runCommand("copyTopicLink")}
          >
            <Link2 className="h-3.5 w-3.5" />
          </SmallButton>
          {link && (
            <>
              <SmallButton
                aria-label="Open link"
                title="Open link"
                onClick={() => followLink(link, navigate)}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </SmallButton>
              <SmallButton aria-label="Remove link" title="Remove link" onClick={() => save(null)}>
                <Trash2 className="h-3.5 w-3.5" />
              </SmallButton>
            </>
          )}
        </div>
      }
    >
      <div
        role="radiogroup"
        aria-label="Link type"
        className="mb-2 inline-flex rounded-md border border-slate-300 p-0.5 dark:border-slate-700"
      >
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            role="radio"
            aria-checked={kind === k.id}
            onClick={() => setKind(k.id)}
            className={
              kind === k.id
                ? "rounded-sm bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
                : "rounded-sm px-2.5 py-0.5 text-xs text-slate-600 dark:text-slate-300"
            }
          >
            {k.label}
          </button>
        ))}
      </div>
      {kind === "url" && (
        <>
          <input
            aria-label="Web address"
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={saveUrl}
            onKeyDown={(e) => e.key === "Enter" && saveUrl()}
            aria-invalid={Boolean(error)}
            className={fieldClass}
          />
          {error && (
            <p role="alert" className="mt-1 text-xs text-red-600">
              {error}
            </p>
          )}
        </>
      )}
      {kind === "topic" && (
        <select
          aria-label="Linked topic"
          value={link?.kind === "topic" ? link.target : ""}
          onChange={(e) => e.target.value && save({ kind: "topic", target: e.target.value })}
          className={fieldClass}
        >
          <option value="">Choose a topic…</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title.length > 60 ? `${t.title.slice(0, 59)}…` : t.title}
            </option>
          ))}
        </select>
      )}
      {kind === "sheet" && (
        <select
          aria-label="Linked sheet"
          value={link?.kind === "sheet" ? link.target : ""}
          onChange={(e) => e.target.value && save({ kind: "sheet", target: e.target.value })}
          className={fieldClass}
        >
          <option value="">
            {sheets.length < 2 ? "Add another sheet to link to it" : "Choose a sheet…"}
          </option>
          {sheets
            .filter((s) => s.id !== currentSheet)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
        </select>
      )}
      {kind === "map" && (
        <select
          aria-label="Linked map"
          value={link?.kind === "map" ? link.target : ""}
          onChange={(e) => e.target.value && save({ kind: "map", target: e.target.value })}
          className={fieldClass}
        >
          <option value="">{maps.isLoading ? "Loading maps…" : "Choose a map…"}</option>
          {(maps.data ?? [])
            .filter((m) => m.id !== mapId)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
        </select>
      )}
    </Section>
  );
}
