/** Who else has this map open: one coloured initial per person, in the editor's top bar. */
import { useMe } from "@/api/auth";
import { distinctPeople, useLiveStore } from "./liveStore";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";

export function PeerAvatars() {
  const peers = useLiveStore((s) => s.peers);
  const status = useLiveStore((s) => s.status);
  const { data: me } = useMe();
  const people = distinctPeople(peers, me?.id);
  if (status === "reconnecting") {
    return (
      <span className="shrink-0 text-xs text-amber-600 dark:text-amber-400" role="status">
        Reconnecting…
      </span>
    );
  }
  if (people.length === 0) return null;
  const shown = people.slice(0, 4);
  const names = people.map((p) => p.name).join(", ");
  return (
    <div
      className="flex shrink-0 items-center -space-x-1.5"
      role="group"
      aria-label={`Also here: ${names}`}
      title={`Also here: ${names}`}
    >
      {shown.map((p) => (
        <span
          key={p.userId}
          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-semibold text-white dark:border-slate-900"
          style={{ background: p.color }}
          aria-hidden
        >
          {initials(p.name)}
        </span>
      ))}
      {people.length > shown.length && (
        <span
          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-500 text-[11px] font-semibold text-white dark:border-slate-900"
          aria-hidden
        >
          +{people.length - shown.length}
        </span>
      )}
    </div>
  );
}
