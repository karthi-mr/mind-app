/**
 * The AI actions. Each one streams into the open sheet as the reply arrives, and every
 * change a run makes is merged into one undo step.
 */
import { create } from "zustand";
import { ApiError } from "@/api/client";
import { AiStreamError, streamAi } from "@/api/ai";
import { toast } from "@/components/toastStore";
import { toTextOutline } from "@/store/clipboard";
import { setNotes } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import { addChild, getTopic, newTopicId, setTitle } from "@/store/topicOps";
import type { SheetContent } from "@/types/sheet";
import { OutlineStream } from "./outlineStream";

interface AiRunState {
  /** What the running request is doing, for the status pill; null when idle. */
  running: string | null;
  controller: AbortController | null;
  stop: () => void;
}

export const useAiStore = create<AiRunState>()((_set, get) => ({
  running: null,
  controller: null,
  stop: () => get().controller?.abort(),
}));

let runs = 0;
const DEFAULT_ROOT_TITLES = new Set(["", "Central Topic"]);

/** Titles from the central topic down to `id`. */
export function topicPath(s: SheetContent, id: string): string[] {
  const path: string[] = [];
  let at: string | null = id;
  while (at && s.topics[at]) {
    path.unshift(s.topics[at]?.title ?? "");
    at = s.topics[at]?.parentId ?? null;
  }
  return path;
}

const escapeHtml = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain text as note HTML: blank lines separate paragraphs. */
export function textToNoteHtml(text: string): string {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p>${escapeHtml(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

interface Run {
  key: string;
  label: string;
  sheetId: string;
  signal: AbortSignal;
}

function begin(label: string): Run | null {
  const doc = useDocStore.getState();
  if (useAiStore.getState().running) {
    toast("An AI request is already running", "info");
    return null;
  }
  if (!doc.sheet || !doc.sheetId) return null;
  const controller = new AbortController();
  useAiStore.setState({ running: label, controller });
  return { key: `ai:${++runs}`, label, sheetId: doc.sheetId, signal: controller.signal };
}

function end(): void {
  useAiStore.setState({ running: null, controller: null });
}

/** One change, merged into the run's undo step; false if the sheet changed under it. */
function apply(run: Run, recipe: (s: SheetContent) => void): boolean {
  const doc = useDocStore.getState();
  if (doc.sheetId !== run.sheetId || !doc.sheet) return false;
  return doc.commit(`AI: ${run.label}`, recipe, undefined, { coalesce: run.key, sticky: true });
}

function report(err: unknown, run: Run): void {
  if (run.signal.aborted) {
    toast("AI stopped. What it added so far is kept; undo removes it.", "info");
  } else if (err instanceof ApiError || err instanceof AiStreamError) {
    toast(err.message, "error");
  } else {
    toast("The AI request failed", "error");
  }
}

/** Stream an outline into topics under `targetId`. */
async function outlineInto(
  run: Run,
  targetId: string,
  action: "generate" | "expand" | "convert",
  body: unknown,
  limit?: number,
): Promise<number> {
  const outline = new OutlineStream(
    targetId,
    (parentId, title) => {
      const id = newTopicId();
      const ok = apply(run, (s) => {
        if (s.topics[parentId]) addChild(s, parentId, id, title);
      });
      return ok ? id : null;
    },
    limit,
  );
  const stopped = new AbortController();
  run.signal.addEventListener("abort", () => stopped.abort());
  try {
    await streamAi(
      action,
      body,
      (text) => {
        if (!outline.push(text)) stopped.abort();
      },
      stopped.signal,
    );
    outline.finish();
  } catch (err) {
    // Hitting the topic limit (or the sheet changing) stops the stream on purpose.
    if (!(stopped.signal.aborted && !run.signal.aborted)) throw err;
  }
  return outline.count;
}

async function guarded(label: string, work: (run: Run) => Promise<void>): Promise<void> {
  const run = begin(label);
  if (!run) return;
  try {
    await work(run);
  } catch (err) {
    report(err, run);
  } finally {
    end();
  }
}

function nothing(count: number): void {
  if (count === 0) toast("The AI didn't suggest anything", "info");
}

/** A whole map from a prompt, under the central topic. */
export function aiGenerate(prompt: string): Promise<void> {
  return guarded("Generate map", async (run) => {
    const sheet = useDocStore.getState().sheet;
    if (!sheet) return;
    const root = sheet.rootTopicId;
    if (DEFAULT_ROOT_TITLES.has(getTopic(sheet, root).title.trim())) {
      apply(run, (s) => setTitle(s, root, prompt.slice(0, 80)));
    }
    nothing(await outlineInto(run, root, "generate", { prompt }));
  });
}

/** `count` new ideas under `topicId`. */
export function aiExpand(topicId: string, count: number): Promise<void> {
  return guarded("Expand", async (run) => {
    const sheet = useDocStore.getState().sheet;
    if (!sheet?.topics[topicId]) return;
    const existing = getTopic(sheet, topicId).children.map((c) => getTopic(sheet, c).title);
    const body = { path: topicPath(sheet, topicId), existing, count };
    nothing(await outlineInto(run, topicId, "expand", body, count));
  });
}

/** Pasted text, organised into topics under `targetId`. */
export function aiConvert(text: string, targetId: string): Promise<void> {
  return guarded("Convert text", async (run) => {
    nothing(await outlineInto(run, targetId, "convert", { text }));
  });
}

/** A summary of the branch, added to the topic's note as it streams. */
export function aiSummarise(topicId: string): Promise<void> {
  return guarded("Summarise", async (run) => {
    const sheet = useDocStore.getState().sheet;
    if (!sheet?.topics[topicId]) return;
    const before = getTopic(sheet, topicId).notes;
    const body = { path: topicPath(sheet, topicId), outline: toTextOutline(sheet, [topicId]) };
    let summary = "";
    await streamAi(
      "summarise",
      body,
      (text) => {
        summary += text;
        if (!summary.trim()) return;
        const html = (before?.html ?? "") + textToNoteHtml(summary);
        const plain = before?.text ? `${before.text}\n\n${summary.trim()}` : summary.trim();
        if (!apply(run, (s) => setNotes(s, topicId, { html, text: plain }))) {
          useAiStore.getState().stop();
        }
      },
      run.signal,
    );
    if (!summary.trim()) toast("The AI didn't write a summary", "info");
  });
}
