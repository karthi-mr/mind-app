import { Download, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";
import { ACCEPTED_FILES, useAttachments } from "@/api/attachments";
import { addFilesToTopic } from "@/features/editor/uploads";
import { removeAttachment } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import type { Topic } from "@/types/sheet";
import { formatBytes } from "@/lib/format";
import { edit } from "../inspectorState";
import { Section, SmallButton } from "../shared";
import { VoiceNote } from "./VoiceNote";

export function AttachmentsSection({ topic }: { topic: Topic }) {
  const mapId = useDocStore((s) => s.mapId);
  const files = useAttachments(topic.attachments.length ? mapId : null);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const byId = new Map((files.data ?? []).map((f) => [f.id, f]));

  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      await addFilesToTopic(
        topic.id,
        [...list].map((f) => f),
      );
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <Section id="attachments" title="Attachments">
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPTED_FILES}
        className="hidden"
        aria-label="Choose files to attach"
        onChange={(e) => void pick(e.target.files)}
      />
      {topic.attachments.length > 0 && (
        <ul className="mb-2 space-y-1">
          {topic.attachments.map((id) => {
            const info = byId.get(id);
            return (
              <li
                key={id}
                className="flex flex-wrap items-center gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-sm dark:bg-slate-800/60"
              >
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate" title={info?.filename}>
                  {info?.filename ?? (files.isLoading ? "Loading…" : "Missing file")}
                </span>
                {info && <span className="text-xs text-slate-500">{formatBytes(info.size)}</span>}
                {info && (
                  <a
                    href={`${info.url}?download=true`}
                    download={info.filename}
                    className="rounded-sm p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                    aria-label={`Download ${info.filename}`}
                    title="Download"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  className="rounded-sm p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                  aria-label={`Remove ${info?.filename ?? "attachment"}`}
                  title="Remove from topic"
                  onClick={() =>
                    edit("Remove attachment", (d) => removeAttachment(d, topic.id, id))
                  }
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                {info?.mime.startsWith("audio/") && (
                  <audio
                    controls
                    preload="none"
                    src={info.url}
                    aria-label={`Play ${info.filename}`}
                    className="h-9 w-full"
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <SmallButton onClick={() => input.current?.click()} disabled={busy}>
        <Paperclip className="h-3.5 w-3.5" /> {busy ? "Uploading…" : "Attach files"}
      </SmallButton>
      <VoiceNote topicId={topic.id} />
    </Section>
  );
}
