/** The running focus session: time left and ideas added; a summary when time is up. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { useDocStore } from "@/store/documentStore";
import {
  extendFocus,
  FOCUS_MINUTES,
  formatRemaining,
  ideasSoFar,
  startFocus,
  stopFocus,
  tickFocus,
  useFocusStore,
} from "./focusSession";

const pill =
  "card absolute left-1/2 top-4 z-20 flex -translate-x-1/2 items-center gap-3 px-3 py-1.5 text-sm shadow-md";
const small =
  "rounded-md px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800";

export function FocusTimer() {
  const endsAt = useFocusStore((s) => s.endsAt);
  const result = useFocusStore((s) => s.result);
  // Re-render when topics change, so the idea count stays current.
  useDocStore((s) => s.sheet);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endsAt === null) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      tickFocus(t);
    }, 500);
    return () => window.clearInterval(id);
  }, [endsAt]);

  if (result) {
    return (
      <div className={pill} role="status">
        <span>
          Time's up! You added{" "}
          <strong>
            {result.ideas} {result.ideas === 1 ? "idea" : "ideas"}
          </strong>{" "}
          in {result.minutes} min.
        </span>
        <button type="button" className={small} onClick={() => extendFocus(5)}>
          5 more minutes
        </button>
        <button type="button" className={small} onClick={() => stopFocus()}>
          Done
        </button>
      </div>
    );
  }
  if (endsAt === null) return null;
  const ideas = ideasSoFar();
  return (
    <div className={pill} role="timer" aria-label="Focus session">
      <Timer className="h-4 w-4 text-slate-400" aria-hidden />
      <span className="font-semibold tabular-nums">{formatRemaining(endsAt - now)}</span>
      <span className="text-slate-500 dark:text-slate-400">
        {ideas} {ideas === 1 ? "idea" : "ideas"}
      </span>
      <button type="button" className={small} onClick={() => extendFocus(5)}>
        +5 min
      </button>
      <button type="button" className={small} onClick={() => stopFocus()}>
        Stop
      </button>
    </div>
  );
}

/** Top-bar menu to start a focus session. */
export function FocusMenu({ iconClassName }: { iconClassName: string }) {
  return (
    <Menu.Root>
      <Menu.Trigger className="btn-ghost px-2" aria-label="Focus session" title="Focus session">
        <Timer className={iconClassName} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          className="card z-50 min-w-52 p-1 text-sm shadow-lg"
        >
          <Menu.Label className="px-3 py-1.5 text-xs text-slate-500">
            Brainstorm with a timer, in zen mode
          </Menu.Label>
          {FOCUS_MINUTES.map((m) => (
            <Menu.Item
              key={m}
              onSelect={() => startFocus(m)}
              className="cursor-pointer rounded-md px-3 py-2 outline-hidden data-highlighted:bg-slate-100 dark:data-highlighted:bg-slate-800"
            >
              {m} minutes
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
