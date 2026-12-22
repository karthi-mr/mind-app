/**
 * Flashcards from a branch: a topic with subtopics or notes is a card, its title the question
 * and what's under it the answer.
 *
 * Cards you know come back after longer and longer gaps (1, 2, 4, 8, 16, 32 days); one you miss
 * comes back in the same session and starts again. Progress is each person's own, so it is kept
 * in the browser rather than in the map everyone shares.
 */
import type { SheetContent } from "@/types/sheet";

export interface Card {
  id: string;
  /** Titles from the branch's top topic down to this one's parent. */
  path: string[];
  question: string;
  answers: string[];
  notes: string;
}

export interface CardProgress {
  /** How many times in a row it was known. */
  streak: number;
  /** The day it's due again (YYYY-MM-DD). */
  due: string;
}

export type Progress = Record<string, CardProgress>;

const GAPS = [1, 2, 4, 8, 16, 32];
/** How many cards later a missed one comes back. */
const REPEAT_AFTER = 3;

export function studyCards(sheet: SheetContent, topicId: string): Card[] {
  const out: Card[] = [];
  const stack: { id: string; path: string[] }[] = [{ id: topicId, path: [] }];
  while (stack.length) {
    const { id, path } = stack.pop() as { id: string; path: string[] };
    const t = sheet.topics[id];
    if (!t) continue;
    const answers = t.children
      .map((c) => sheet.topics[c]?.title.trim() ?? "")
      .filter((text) => text);
    const notes = t.notes?.text.trim() ?? "";
    if (t.title.trim() && (answers.length || notes))
      out.push({ id, path, question: t.title.trim(), answers, notes });
    for (let i = t.children.length - 1; i >= 0; i--)
      stack.push({ id: t.children[i] as string, path: [...path, t.title.trim()] });
  }
  return out;
}

export const isDue = (p: CardProgress | undefined, today: string) => !p || p.due <= today;

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function nextProgress(
  p: CardProgress | undefined,
  knew: boolean,
  today: string,
): CardProgress {
  if (!knew) return { streak: 0, due: today };
  const streak = (p?.streak ?? 0) + 1;
  return { streak, due: addDays(today, GAPS[Math.min(streak, GAPS.length) - 1] as number) };
}

/** The cards still to come after answering the first: a missed one goes back in a bit later. */
export function advance(queue: string[], knew: boolean): string[] {
  const [first, ...rest] = queue;
  if (!first || knew) return rest;
  return [...rest.slice(0, REPEAT_AFTER), first, ...rest.slice(REPEAT_AFTER)];
}

const key = (sheetId: string) => `mf-study:${sheetId}`;

export function loadProgress(sheetId: string): Progress {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key(sheetId)) ?? "{}");
    if (typeof raw !== "object" || raw === null) return {};
    return Object.fromEntries(
      Object.entries(raw as Record<string, Partial<CardProgress>>).filter(
        ([, p]) => typeof p?.streak === "number" && typeof p.due === "string",
      ),
    ) as Progress;
  } catch {
    return {};
  }
}

export function saveProgress(sheetId: string, progress: Progress): void {
  try {
    localStorage.setItem(key(sheetId), JSON.stringify(progress));
  } catch {
    /* Private browsing or full storage: the session still works. */
  }
}
