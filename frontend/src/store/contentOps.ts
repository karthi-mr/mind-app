/** Pure edits for topic content (Phase 3). All take an Immer draft or a plain sheet. */
import { groupOf } from "@/icons/markerDefs";
import { localToday, rollTask } from "@/lib/recurrence";
import type {
  Comment,
  Hyperlink,
  NoteContent,
  SheetContent,
  TaskInfo,
  Topic,
  TopicImage,
  TopicStyle,
} from "@/types/sheet";

function topicOf(s: SheetContent, id: string): Topic {
  const t = s.topics[id];
  if (!t) throw new Error(`Unknown topic ${id}`);
  return t;
}

// ---- markers ------------------------------------------------------------------------------

/** Add the marker to every topic, or remove it from all of them if they all have it. */
export function toggleMarker(s: SheetContent, ids: string[], markerId: string): void {
  const topics = ids.map((id) => topicOf(s, id));
  const allHave = topics.every((t) => t.markers.includes(markerId));
  const group = groupOf(markerId);
  for (const t of topics) {
    if (allHave) {
      t.markers = t.markers.filter((m) => m !== markerId);
      continue;
    }
    if (t.markers.includes(markerId)) continue;
    const kept = group?.exclusive
      ? t.markers.filter((m) => groupOf(m)?.id !== group.id)
      : t.markers;
    t.markers = [...kept, markerId];
  }
}

export function removeMarker(s: SheetContent, id: string, markerId: string): void {
  const t = topicOf(s, id);
  t.markers = t.markers.filter((m) => m !== markerId);
}

// ---- labels -------------------------------------------------------------------------------

export function normalizeLabel(label: string): string {
  return label.replace(/\s+/g, " ").trim().slice(0, 100);
}

export function addLabel(s: SheetContent, ids: string[], label: string): void {
  const clean = normalizeLabel(label);
  if (!clean) return;
  for (const id of ids) {
    const t = topicOf(s, id);
    const exists = t.labels.some((l) => l.toLowerCase() === clean.toLowerCase());
    if (!exists && t.labels.length < 50) t.labels.push(clean);
  }
}

export function removeLabel(s: SheetContent, ids: string[], label: string): void {
  for (const id of ids) {
    const t = topicOf(s, id);
    t.labels = t.labels.filter((l) => l !== label);
  }
}

/** Every label used in the sheet, most used first, for reuse/autocomplete. */
export function allLabels(s: SheetContent): string[] {
  const counts = new Map<string, number>();
  for (const t of Object.values(s.topics)) {
    for (const l of t.labels) counts.set(l, (counts.get(l) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([l]) => l);
}

// ---- notes, link, equation ----------------------------------------------------------------

export function setNotes(s: SheetContent, id: string, notes: NoteContent | null): void {
  const empty = !notes || (!notes.text.trim() && !/<(img|hr|li)\b/i.test(notes.html));
  topicOf(s, id).notes = empty ? null : notes;
}

const SAFE_URL = /^(https?:\/\/\S+|mailto:\S+)$/i;

/** Turn user input into a safe web link: adds https:// to bare domains; null if unsafe. */
export function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (SAFE_URL.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null; // some other scheme (javascript:, data:)
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}`;
  if (/^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(value)) return `https://${value}`;
  return null;
}

export function setHyperlink(s: SheetContent, id: string, link: Hyperlink | null): void {
  topicOf(s, id).hyperlink = link;
}

export function setEquation(s: SheetContent, id: string, latex: string | null): void {
  const value = latex?.trim() ? latex : null;
  topicOf(s, id).equation = value;
}

// ---- images and attachments ---------------------------------------------------------------

export const MAX_IMAGE_SIDE = 1600;
export const DEFAULT_IMAGE_WIDTH = 240;

/** Scale natural image dimensions to a sensible default size inside a topic. */
export function fitImageSize(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth = DEFAULT_IMAGE_WIDTH,
): { width: number; height: number } {
  const w = Math.max(1, naturalWidth);
  const h = Math.max(1, naturalHeight);
  const scale = Math.min(1, maxWidth / w, maxWidth / h);
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

export function setImage(s: SheetContent, id: string, image: TopicImage | null): void {
  topicOf(s, id).image = image;
}

/** Resize keeping the aspect ratio, clamped to [16, MAX_IMAGE_SIDE]. */
export function resizeImage(s: SheetContent, id: string, width: number): void {
  const img = topicOf(s, id).image;
  if (!img) return;
  const ratio = img.height / img.width;
  const w = Math.round(Math.min(MAX_IMAGE_SIDE, Math.max(16, width)));
  img.width = w;
  img.height = Math.max(1, Math.round(w * ratio));
}

export function setImagePlacement(
  s: SheetContent,
  id: string,
  placement: TopicImage["placement"],
): void {
  const img = topicOf(s, id).image;
  if (img) img.placement = placement;
}

export function addAttachment(s: SheetContent, id: string, attachmentId: string): void {
  const t = topicOf(s, id);
  if (!t.attachments.includes(attachmentId)) t.attachments.push(attachmentId);
}

export function removeAttachment(s: SheetContent, id: string, attachmentId: string): void {
  const t = topicOf(s, id);
  t.attachments = t.attachments.filter((a) => a !== attachmentId);
}

// ---- task ---------------------------------------------------------------------------------

export function setTask(
  s: SheetContent,
  id: string,
  patch: Partial<TaskInfo> | null,
  today: string = localToday(),
): void {
  const t = topicOf(s, id);
  if (patch === null) {
    t.task = null;
    return;
  }
  const next: TaskInfo = { ...(t.task ?? { done: false }), ...patch };
  if (next.done && patch.done !== undefined) next.progress = 100;
  if (patch.progress !== undefined && patch.progress !== null) next.done = patch.progress >= 100;
  // Finishing a recurring task moves it to its next date instead of leaving it done.
  const finishing = (patch.done === true || (patch.progress ?? 0) >= 100) && !t.task?.done;
  t.task = finishing && next.repeat ? rollTask(next, today) : next;
}

// ---- comments -----------------------------------------------------------------------------

export interface CommentMeta {
  authorId: string;
  authorName: string;
  /** Ids of the people @mentioned. */
  mentions: string[];
}

export function addComment(
  s: SheetContent,
  id: string,
  commentId: string,
  text: string,
  at: Date,
  meta?: CommentMeta,
  replyTo?: string,
): void {
  const clean = text.trim();
  if (!clean) return;
  const topic = topicOf(s, id);
  const root = replyTo ? threadRoot(topic.comments, replyTo) : undefined;
  topic.comments.push({
    id: commentId,
    text: clean.slice(0, 5000),
    createdAt: at.toISOString(),
    ...(root ? { replyTo: root.id } : {}),
    ...(meta
      ? {
          authorId: meta.authorId,
          authorName: meta.authorName.slice(0, 120),
          mentions: [...new Set(meta.mentions)].slice(0, 20),
        }
      : {}),
  });
}

/** People named as `@Display Name` in a comment, longest names first so "@Ann Lee" wins. */
export function mentionsIn(text: string, people: { id: string; name: string }[]): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  const sorted = [...people].sort((a, b) => b.name.length - a.name.length);
  let rest = lower;
  for (const p of sorted) {
    const tag = `@${p.name.toLowerCase()}`;
    if (p.name && rest.includes(tag)) {
      found.push(p.id);
      rest = rest.split(tag).join(" ");
    }
  }
  return found;
}

/** The `@query` being typed just before the caret, if any. */
export function mentionQueryAt(
  value: string,
  caret: number,
): { start: number; query: string } | null {
  const before = value.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0 || (at > 0 && !/\s/.test(before[at - 1] as string))) return null;
  const query = before.slice(at + 1);
  if (query.length > 40 || /[\n@]/.test(query)) return null;
  return { start: at, query };
}

export function updateComment(s: SheetContent, id: string, commentId: string, text: string): void {
  const c = topicOf(s, id).comments.find((x) => x.id === commentId);
  if (c && text.trim()) c.text = text.trim().slice(0, 5000);
}

/** Deleting a thread's first comment deletes its replies too. */
export function deleteComment(s: SheetContent, id: string, commentId: string): void {
  const t = topicOf(s, id);
  t.comments = t.comments.filter((c) => c.id !== commentId && c.replyTo !== commentId);
}

/** The comment that starts the thread `commentId` belongs to. */
function threadRoot(comments: Comment[], commentId: string): Comment | undefined {
  const c = comments.find((x) => x.id === commentId);
  if (!c) return undefined;
  return (c.replyTo && comments.find((x) => x.id === c.replyTo)) || c;
}

export function setThreadResolved(
  s: SheetContent,
  id: string,
  commentId: string,
  resolved: boolean,
): void {
  const root = threadRoot(topicOf(s, id).comments, commentId);
  if (root) root.resolved = resolved;
}

export interface CommentThread {
  root: Comment;
  replies: Comment[];
  resolved: boolean;
}

/** Comments grouped into threads, in order; a reply whose thread is gone starts its own. */
export function commentThreads(comments: Comment[]): CommentThread[] {
  const ids = new Set(comments.map((c) => c.id));
  const threads = new Map<string, CommentThread>();
  for (const c of comments) {
    const rootId = c.replyTo && ids.has(c.replyTo) ? c.replyTo : c.id;
    const thread = threads.get(rootId);
    if (rootId === c.id && !thread) {
      threads.set(c.id, { root: c, replies: [], resolved: !!c.resolved });
    } else if (thread) {
      thread.replies.push(c);
    } else {
      // A reply listed before its thread's first comment: treat it as a thread for now.
      threads.set(c.id, { root: c, replies: [], resolved: !!c.resolved });
    }
  }
  return [...threads.values()];
}

/** Comments in threads that aren't resolved. */
export function openCommentCount(comments: Comment[]): number {
  return commentThreads(comments)
    .filter((t) => !t.resolved)
    .reduce((n, t) => n + 1 + t.replies.length, 0);
}

// ---- style --------------------------------------------------------------------------------

/** Merge a style patch into every topic; `undefined` values remove the override. */
export function setStyle(s: SheetContent, ids: string[], patch: Partial<TopicStyle>): void {
  for (const id of ids) {
    const style = topicOf(s, id).style as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete style[key];
      else style[key] = value;
    }
  }
}

/** Which kinds of extra content a topic shows as indicator icons. */
export function indicatorsOf(t: Topic): IndicatorKind[] {
  const out: IndicatorKind[] = [];
  if (t.notes) out.push("notes");
  if (t.hyperlink) out.push("link");
  if (t.attachments.length) out.push("attachment");
  if (t.comments.length) out.push("comments");
  if (t.task) out.push("task");
  return out;
}

export type IndicatorKind = "notes" | "link" | "attachment" | "comments" | "task";
