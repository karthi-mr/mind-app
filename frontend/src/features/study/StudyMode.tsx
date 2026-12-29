/** Full-screen flashcards for one branch. Space shows the answer; 1 and 2 grade it. */
import { Check, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useViewStore } from "@/features/views/viewStore";
import { localToday } from "@/lib/recurrence";
import { useDocStore } from "@/store/documentStore";
import {
  advance,
  isDue,
  loadProgress,
  nextProgress,
  type Progress,
  saveProgress,
  studyCards,
} from "./study";

const NO_IDS: string[] = [];

export function StudyMode({ topicId, sheetId }: { topicId: string; sheetId: string }) {
  const sheet = useDocStore((s) => s.sheet);
  const cards = useMemo(() => (sheet ? studyCards(sheet, topicId) : []), [sheet, topicId]);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const [progress, setProgress] = useState<Progress>(() => loadProgress(sheetId));
  const [queue, setQueue] = useState<string[]>(() => {
    const today = localToday();
    return cards.filter((c) => isDue(progress[c.id], today)).map((c) => c.id);
  });
  const [shown, setShown] = useState(false);
  const [missed, setMissed] = useState<string[]>(NO_IDS);
  const [answered, setAnswered] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  // A topic deleted meanwhile (by someone else) drops out.
  const left = queue.filter((id) => byId.has(id));
  const card = left[0] ? byId.get(left[0]) : undefined;
  const close = useCallback(() => useViewStore.getState().setStudy(null), []);

  const start = (ids: string[]) => {
    setQueue(ids);
    setShown(false);
    setMissed(NO_IDS);
    setAnswered(0);
  };

  const grade = (knew: boolean) => {
    if (!card || !shown) return;
    // Missed earlier in this session: it's known now, but still comes back tomorrow.
    const before = missed.includes(card.id) ? undefined : progress[card.id];
    const next = { ...progress, [card.id]: nextProgress(before, knew, localToday()) };
    setProgress(next);
    saveProgress(sheetId, next);
    if (!knew && !missed.includes(card.id)) setMissed([...missed, card.id]);
    setAnswered((n) => n + 1);
    setQueue(advance(left, knew));
    setShown(false);
  };

  // Keep focus inside, and give it back afterwards.
  useEffect(() => {
    const before = document.activeElement;
    root.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  // Buttons come and go with each card: when the focused one does, keep the keys working.
  useEffect(() => {
    if (!root.current?.contains(document.activeElement)) root.current?.focus();
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") close();
    else if (e.key === "Tab") {
      const items = [...(root.current?.querySelectorAll<HTMLElement>("button") ?? [])];
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge || document.activeElement === root.current) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    } else if (card && !shown && e.key === " " && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      setShown(true);
    } else if (card && shown && e.key === "1") grade(false);
    else if (card && shown && e.key === "2") grade(true);
  };

  const title = sheet?.topics[topicId]?.title || "Untitled";
  const known = cards.length - left.length;
  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={`Study: ${title}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="mf-page-bg fixed inset-0 z-50 flex flex-col bg-slate-50 outline-hidden dark:bg-slate-950"
    >
      <div className="flex items-center gap-3 px-5 py-4">
        <h2 className="min-w-0 truncate text-sm font-semibold">Study: {title}</h2>
        {card && (
          <span className="shrink-0 text-xs text-slate-600 dark:text-slate-300">
            {left.length} to go
          </span>
        )}
        <div className="flex-1" />
        <button
          type="button"
          className="btn-ghost p-2"
          aria-label="Close study mode"
          onClick={close}
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 pb-10">
        <div className="my-auto w-full max-w-2xl">
          {cards.length === 0 ? (
            <div className="card p-8 text-center">
              <p className="text-lg font-semibold">Nothing to study here yet</p>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                A topic becomes a card when it has subtopics or notes: its title is the question,
                and they are the answer.
              </p>
            </div>
          ) : card ? (
            <div className="card p-6 sm:p-10">
              {card.path.length > 0 && (
                <p className="mb-2 truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                  {card.path.join(" › ")}
                </p>
              )}
              <p className="whitespace-pre-wrap text-2xl font-bold sm:text-3xl">{card.question}</p>
              <div aria-live="polite" className="mt-6 min-h-24">
                {shown ? (
                  <>
                    {card.answers.length > 0 && (
                      <ul className="list-disc space-y-1.5 pl-5 text-base">
                        {card.answers.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    )}
                    {card.notes && (
                      <p className="mt-4 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
                        {card.notes}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {card.answers.length > 0
                      ? `${card.answers.length} ${card.answers.length === 1 ? "thing" : "things"} to remember.`
                      : "Answer in the notes."}
                  </p>
                )}
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                {shown ? (
                  <>
                    <button
                      key="missed"
                      type="button"
                      className="btn-ghost border border-slate-300 dark:border-slate-600"
                      onClick={() => grade(false)}
                    >
                      <RotateCcw className="h-4 w-4" /> Missed it (1)
                    </button>
                    <button
                      key="knew"
                      type="button"
                      className="btn-primary"
                      onClick={() => grade(true)}
                    >
                      <Check className="h-4 w-4" /> Knew it (2)
                    </button>
                  </>
                ) : (
                  <button
                    key="show"
                    type="button"
                    className="btn-primary"
                    onClick={() => setShown(true)}
                  >
                    Show answer (Space)
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="card p-8 text-center" role="status">
              <p className="text-2xl font-bold">
                {answered ? "Done for now" : "Nothing due today"}
              </p>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {answered
                  ? `${known - missed.length} of ${cards.length} known first time${
                      missed.length ? `, ${missed.length} missed` : ""
                    }.`
                  : `All ${cards.length} cards are known. They come back on their own days.`}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                {missed.length > 0 && (
                  <button type="button" className="btn-primary" onClick={() => start(missed)}>
                    Go over the missed ones
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost border border-slate-300 dark:border-slate-600"
                  onClick={() => start(cards.map((c) => c.id))}
                >
                  Study all {cards.length} cards
                </button>
                <button type="button" className="btn-ghost" onClick={close}>
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
