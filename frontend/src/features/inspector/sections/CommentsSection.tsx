import { Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useMe } from "@/api/auth";
import { useMembers } from "@/api/members";
import { isMac } from "@/hooks/hotkeys";
import { newTopicId } from "@/store/topicOps";
import { addComment, deleteComment, mentionQueryAt, mentionsIn } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import type { Topic } from "@/types/sheet";
import { formatTimestamp } from "@/lib/format";
import { edit, fieldClass } from "../inspectorState";
import { Section } from "../shared";

export function CommentsSection({ topic }: { topic: Topic }) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const mapId = useDocStore((s) => s.mapId) ?? undefined;
  const { data: me } = useMe();
  const members = useMembers(mapId);
  // People to @mention: everyone else on a shared map.
  const people = useMemo(
    () =>
      (members.data ?? [])
        .filter((m) => m.user_id !== me?.id)
        .map((m) => ({ id: m.user_id, name: m.display_name })),
    [members.data, me?.id],
  );
  const query = people.length ? mentionQueryAt(text, caret) : null;
  const suggestions = query
    ? people.filter((p) => p.name.toLowerCase().startsWith(query.query.toLowerCase())).slice(0, 6)
    : [];

  const pickMention = (name: string) => {
    if (!query) return;
    const next = `${text.slice(0, query.start)}@${name} ${text.slice(caret)}`;
    const at = query.start + name.length + 2;
    setText(next);
    setCaret(at);
    setActive(0);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(at, at);
    });
  };

  const submit = () => {
    if (!text.trim()) return;
    const id = newTopicId().replace(/^t_/, "c_");
    const meta =
      me && people.length
        ? { authorId: me.id, authorName: me.display_name, mentions: mentionsIn(text, people) }
        : undefined;
    edit("Add comment", (d) => addComment(d, topic.id, id, text, new Date(), meta));
    setText("");
    setCaret(0);
  };

  return (
    <Section
      id="comments"
      title={topic.comments.length ? `Comments (${topic.comments.length})` : "Comments"}
    >
      {topic.comments.length > 0 && (
        <ol className="mb-2 space-y-2">
          {topic.comments.map((c) => (
            <li
              key={c.id}
              className="group rounded-md bg-slate-50 px-2.5 py-2 dark:bg-slate-800/60"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {c.authorName && (
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {c.authorName} ·{" "}
                    </span>
                  )}
                  <time dateTime={c.createdAt}>{formatTimestamp(c.createdAt)}</time>
                </span>
                <button
                  type="button"
                  aria-label="Delete comment"
                  title="Delete comment"
                  className="rounded p-0.5 text-slate-400 opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
                  onClick={() => edit("Delete comment", (d) => deleteComment(d, topic.id, c.id))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm">{c.text}</p>
            </li>
          ))}
        </ol>
      )}
      <div className="relative">
        <textarea
          ref={box}
          aria-label="New comment"
          rows={2}
          placeholder={
            people.length ? "Write a comment… type @ to mention someone" : "Write a comment…"
          }
          value={text}
          maxLength={5000}
          aria-autocomplete={people.length ? "list" : undefined}
          aria-controls={suggestions.length ? "mention-list" : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart ?? e.target.value.length);
            setActive(0);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
          onKeyDown={(e) => {
            if (suggestions.length) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const step = e.key === "ArrowDown" ? 1 : -1;
                setActive((i) => (i + step + suggestions.length) % suggestions.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pickMention((suggestions[active] ?? suggestions[0])?.name ?? "");
                return;
              }
            }
            if (e.key === "Enter" && (isMac ? e.metaKey : e.ctrlKey)) {
              e.preventDefault();
              submit();
            }
          }}
          className={fieldClass}
        />
        {suggestions.length > 0 && (
          <ul
            id="mention-list"
            role="listbox"
            aria-label="Mention someone"
            className="card absolute left-0 right-0 top-full z-20 mt-1 p-1 shadow-lg"
          >
            {suggestions.map((p, i) => (
              <li
                key={p.id}
                role="option"
                aria-selected={i === active}
                className={`cursor-pointer rounded px-2 py-1 text-sm ${
                  i === active ? "bg-slate-100 dark:bg-slate-800" : ""
                }`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickMention(p.name);
                }}
              >
                @{p.name}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-1.5 flex items-center justify-between">
        <span className="text-[11px] text-slate-400">{isMac ? "⌘" : "Ctrl"}+Enter to add</span>
        <button
          type="button"
          className="btn-primary px-3 py-1 text-xs"
          disabled={!text.trim()}
          onClick={submit}
        >
          Add comment
        </button>
      </div>
    </Section>
  );
}
