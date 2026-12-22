/** Comments on any map you can open that @mention you, newest first. */
import { AtSign } from "lucide-react";
import { Link } from "react-router-dom";
import { topicHref } from "@/api/links";
import { useMentions } from "@/api/members";
import { formatTimestamp } from "@/lib/format";

export function MentionResults() {
  const mentions = useMentions();
  return (
    <section className="min-w-0 flex-1">
      <h1 className="mb-1 flex items-center gap-2 text-2xl font-semibold">
        <AtSign className="h-6 w-6 shrink-0 text-slate-400" aria-hidden />
        Mentions
      </h1>
      <p className="mb-6 text-sm text-slate-500">
        {mentions.data
          ? mentions.data.length
            ? "Comments that mention you, newest first."
            : "Nobody has mentioned you yet. On a shared map, people can type @ and your name in a comment."
          : "Loading…"}
      </p>
      {mentions.data && mentions.data.length > 0 && (
        <ul
          className="card divide-y divide-slate-200 dark:divide-slate-800"
          aria-label="Comments that mention you"
        >
          {mentions.data.map((m) => (
            <li key={`${m.sheet_id}:${m.topic_id}:${m.comment_id}`}>
              <Link
                to={topicHref(m)}
                className="block px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <div className="line-clamp-2 text-sm">{m.text}</div>
                <div className="truncate text-xs text-slate-500">
                  {m.author_name ? `${m.author_name} · ` : ""}
                  {m.map_title} · {m.topic_title}
                  {m.created_at ? ` · ${formatTimestamp(m.created_at)}` : ""}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
