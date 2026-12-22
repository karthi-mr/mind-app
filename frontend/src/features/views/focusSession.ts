/**
 * Focus sessions: a brainstorm timer that hides everything but the map (zen mode) and
 * counts the ideas added while it runs.
 */
import { create } from "zustand";
import { useDocStore } from "@/store/documentStore";
import { setZen } from "./viewCommands";

export const FOCUS_MINUTES = [5, 10, 15, 25] as const;

interface FocusState {
  /** When the session ends (ms since epoch); null when no session is running. */
  endsAt: number | null;
  minutes: number;
  /** Topics on the sheet when the session started, to count new ideas. */
  startTopics: number;
  /** Set when time runs out: how many ideas were added. */
  result: { ideas: number; minutes: number } | null;
}

export const useFocusStore = create<FocusState>()(() => ({
  endsAt: null,
  minutes: 0,
  startTopics: 0,
  result: null,
}));

export function topicCount(): number {
  return Object.keys(useDocStore.getState().sheet?.topics ?? {}).length;
}

export function ideasSoFar(): number {
  return Math.max(0, topicCount() - useFocusStore.getState().startTopics);
}

export function startFocus(minutes: number, now = Date.now()): void {
  useFocusStore.setState({
    endsAt: now + minutes * 60_000,
    minutes,
    startTopics: topicCount(),
    result: null,
  });
  setZen(true);
}

export function extendFocus(minutes: number, now = Date.now()): void {
  const s = useFocusStore.getState();
  // After time ran out, carry on counting from where the last session started.
  const base = s.endsAt && s.endsAt > now ? s.endsAt : now;
  useFocusStore.setState({
    endsAt: base + minutes * 60_000,
    minutes: s.minutes + minutes,
    result: null,
  });
}

/** Called by the timer each tick; ends the session when time is up. */
export function tickFocus(now = Date.now()): void {
  const s = useFocusStore.getState();
  if (s.endsAt !== null && now >= s.endsAt) {
    useFocusStore.setState({ endsAt: null, result: { ideas: ideasSoFar(), minutes: s.minutes } });
  }
}

export function stopFocus(leaveZen = true): void {
  useFocusStore.setState({ endsAt: null, result: null, minutes: 0 });
  if (leaveZen) setZen(false);
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
}
