import { CheckCircle2, MessageSquareReply, RotateCcw, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useMe } from "@/api/auth";
import { useMembers } from "@/api/members";
import { isMac } from "@/hooks/hotkeys";
import { newTopicId } from "@/store/topicOps";
import {
  addComment,
  commentThreads,
  deleteComment,
  mentionQueryAt,
  mentionsIn,
  openCommentCount,
  setThreadResolved,
} from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import type { Comment, Topic } from "@/types/sheet";
import { formatTimestamp } from "@/lib/format";
import { edit, fieldClass } from "../inspectorState";
import { Section } from "../shared";

interface Person {
  id: string;
  name: string;
}

/** Everyone else on a shared map, for @mentions; empty on a map only you use. */
function usePeople(): { people: Person[]; me: { id: string; display_name: string } | undefined } {
  const mapId = useDocStore((s) => s.mapId) ?? undefined;
  const { data: me } = useMe();
  const members = useMembers(mapId);
  const people = useMemo(
    () =>
      (members.data ?? [])
        .filter((m) => m.user_id !== me?.id)
        .map((m) => ({ id: m.user_id, name: m.display_name })),
    [members.data, me?.id],
  );
  return { people, me: me ?? undefined };
}

export function CommentsSection({ topic }: { topic: Topic }) {
  const { people, me } = usePeople();
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const threads = commentThreads(topic.comments);
  const open = threads.filter((t) => !t.resolved);
  const resolved = threads.filter((t) => t.resolved);
  const openCount = openCommentCount(topic.comments);

  const add = (text: string, replyTo?: string) => {
    const id = newTopicId().replace(/^t_/, "c_");
    const meta =
      me && people.length
        ? { authorId: me.id, authorName: me.display_name, mentions: mentionsIn(text, people) }
        : undefined;
    edit(replyTo ? "Reply to comment" : "Add comment", (d) =>
      addComment(d, topic.id, id, text, new Date(), meta, replyTo),
    );
  };

  const renderThread = (t: (typeof threads)[number]) => (
    <li
      key={t.root.id}
      className={`rounded-md bg-slate-50 px-2.5 py-2 dark:bg-slate-800/60 ${
        t.resolved ? "opacity-75" : ""
      }`}
      aria-label={t.resolved ? "Resolved thread" : "Comment thread"}
    >
      <CommentBody comment={t.root} topicId={topic.id} />
      {t.replies.length > 0 && (
        <ol className="mt-2 space-y-2 border-l-2 border-slate-200 pl-2.5 dark:border-slate-700">
          {t.replies.map((r) => (
            <li key={r.id}>
              <CommentBody comment={r} topicId={topic.id} />
            </li>
          ))}
        </ol>
      )}
      {replyingTo === t.root.id ? (
        <div className="mt-2">
          <CommentComposer
            people={people}
            label="Reply"
            submitLabel="Reply"
            autoFocus
            onSubmit={(text) => {
              add(text, t.root.id);
              setReplyingTo(null);
            }}
            onCancel={() => setReplyingTo(null)}
          />
        </div>
      ) : (
        <div className="mt-1.5 flex gap-1">
          {!t.resolved && (
            <button
              type="button"
              className="btn-ghost px-1.5 py-0.5 text-xs"
              onClick={() => setReplyingTo(t.root.id)}
            >
              <MessageSquareReply className="h-3.5 w-3.5" aria-hidden /> Reply
            </button>
          )}
          <button
            type="button"
            className="btn-ghost px-1.5 py-0.5 text-xs"
            onClick={() =>
              edit(t.resolved ? "Reopen comment thread" : "Resolve comment thread", (d) =>
                setThreadResolved(d, topic.id, t.root.id, !t.resolved),
              )
            }
          >
            {t.resolved ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reopen
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Resolve
              </>
            )}
          </button>
        </div>
      )}
    </li>
  );

  return (
    <Section id="comments" title={openCount ? `Comments (${openCount})` : "Comments"}>
      {open.length > 0 && <ol className="mb-2 space-y-2">{open.map(renderThread)}</ol>}
      {resolved.length > 0 && (
        <div className="mb-2">
          <button
            type="button"
            className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            aria-expanded={showResolved}
            onClick={() => setShowResolved((v) => !v)}
          >
            {showResolved ? "Hide" : "Show"} {resolved.length} resolved{" "}
            {resolved.length === 1 ? "thread" : "threads"}
          </button>
          {showResolved && <ol className="mt-2 space-y-2">{resolved.map(renderThread)}</ol>}
        </div>
      )}
      <CommentComposer
        people={people}
        label="New comment"
        submitLabel="Add comment"
        onSubmit={add}
      />
    </Section>
  );
}

function CommentBody({ comment: c, topicId }: { comment: Comment; topicId: string }) {
  return (
    <div className="group">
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
          aria-label={c.replyTo ? "Delete reply" : "Delete comment"}
          title={c.replyTo ? "Delete reply" : "Delete comment and its replies"}
          className="rounded p-0.5 text-slate-400 opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
          onClick={() => edit("Delete comment", (d) => deleteComment(d, topicId, c.id))}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{c.text}</p>
    </div>
  );
}

/** A comment box with @mention suggestions; ⌘/Ctrl+Enter submits. */
function CommentComposer({
  people,
  label,
  submitLabel,
  autoFocus,
  onSubmit,
  onCancel,
}: {
  people: Person[];
  label: string;
  submitLabel: string;
  autoFocus?: boolean;
  onSubmit: (text: string) => void;
  onCancel?: () => void;
}) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const listId = useMemo(() => `mention-list-${Math.random().toString(36).slice(2, 8)}`, []);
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
    onSubmit(text);
    setText("");
    setCaret(0);
  };

  return (
    <div>
      <div className="relative">
        <textarea
          ref={box}
          aria-label={label}
          rows={2}
          autoFocus={autoFocus}
          placeholder={
            people.length ? "Write a comment… type @ to mention someone" : "Write a comment…"
          }
          value={text}
          maxLength={5000}
          aria-autocomplete={people.length ? "list" : undefined}
          aria-controls={suggestions.length ? listId : undefined}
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
            if (e.key === "Escape" && onCancel) {
              e.preventDefault();
              e.stopPropagation();
              onCancel();
              return;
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
            id={listId}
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
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">{isMac ? "⌘" : "Ctrl"}+Enter to add</span>
        <span className="flex gap-1">
          {onCancel && (
            <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button
            type="button"
            className="btn-primary px-3 py-1 text-xs"
            disabled={!text.trim()}
            onClick={submit}
          >
            {submitLabel}
          </button>
        </span>
      </div>
    </div>
  );
}
