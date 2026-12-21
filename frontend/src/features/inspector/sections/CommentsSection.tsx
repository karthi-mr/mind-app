import { Trash2 } from "lucide-react";
import { useState } from "react";
import { isMac } from "@/hooks/hotkeys";
import { newTopicId } from "@/store/topicOps";
import { addComment, deleteComment } from "@/store/contentOps";
import type { Topic } from "@/types/sheet";
import { formatTimestamp } from "@/lib/format";
import { edit, fieldClass } from "../inspectorState";
import { Section } from "../shared";

export function CommentsSection({ topic }: { topic: Topic }) {
  const [text, setText] = useState("");
  const submit = () => {
    if (!text.trim()) return;
    const id = newTopicId().replace(/^t_/, "c_");
    edit("Add comment", (d) => addComment(d, topic.id, id, text, new Date()));
    setText("");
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
                <time
                  dateTime={c.createdAt}
                  className="text-[11px] text-slate-500 dark:text-slate-400"
                >
                  {formatTimestamp(c.createdAt)}
                </time>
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
      <textarea
        aria-label="New comment"
        rows={2}
        placeholder="Write a comment…"
        value={text}
        maxLength={5000}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (isMac ? e.metaKey : e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
        className={fieldClass}
      />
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
