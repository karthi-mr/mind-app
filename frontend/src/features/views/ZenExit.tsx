/** The only control left in zen mode: a quiet button to leave it. */
import { Shrink } from "lucide-react";
import { setZen } from "./viewCommands";

export function ZenExit() {
  return (
    <button
      className="card absolute right-4 top-4 z-20 flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-500 opacity-40 shadow-sm transition-opacity hover:opacity-100 focus:opacity-100"
      onClick={() => setZen(false)}
      aria-label="Leave zen mode"
      title="Leave zen mode (Mod+Alt+Z or Esc)"
    >
      <Shrink className="h-3.5 w-3.5" />
      Exit zen
    </button>
  );
}
