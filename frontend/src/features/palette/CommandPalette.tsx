/**
 * The command palette (Mod+P): find any command, map or topic. Typing an idea also offers
 * to capture it straight into the Inbox map.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { FileText, Hash, Lightbulb, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useMe } from "@/api/auth";
import { useMaps, useTopicSearch } from "@/api/maps";
import { formatCombo } from "@/hooks/hotkeys";
import { useUiStore } from "@/store/uiStore";
import { matchScore, type PaletteAction, usePaletteActions, usePaletteStore } from "./paletteStore";
import { QuickCapture } from "./QuickCapture";

interface Row {
  id: string;
  label: string;
  hint?: string;
  keys?: string;
  icon: "action" | "map" | "topic" | "capture";
  run: () => void;
}

const ICONS = { action: Zap, map: FileText, topic: Hash, capture: Lightbulb };

/** Actions available everywhere once signed in. */
function useGlobalActions() {
  const navigate = useNavigate();
  const provider = useCallback(
    (): PaletteAction[] => [
      { id: "go-maps", group: "Go to", label: "All maps", run: () => navigate("/maps") },
      {
        id: "go-tasks",
        group: "Go to",
        label: "My tasks",
        keywords: "todo due overdue checklist",
        run: () => navigate("/maps?tasks=1"),
      },
      {
        id: "go-workload",
        group: "Go to",
        label: "Workload",
        keywords: "team busy capacity assignee people tasks",
        run: () => navigate("/maps?workload=1"),
      },
      {
        id: "go-mentions",
        group: "Go to",
        label: "Mentions",
        keywords: "comments @",
        run: () => navigate("/maps?mentions=1"),
      },
      {
        id: "go-whats-new",
        group: "Go to",
        label: "What's new",
        keywords: "version changelog release",
        run: () => navigate("/whats-new"),
      },
      {
        id: "go-settings",
        group: "Go to",
        label: "Settings",
        keywords: "account password",
        run: () => navigate("/settings"),
      },
      {
        id: "capture",
        group: "Create",
        label: "Quick capture…",
        keywords: "idea inbox note",
        run: () => usePaletteStore.getState().openCapture(),
      },
      {
        id: "theme-system",
        group: "Appearance",
        label: "Theme: follow the system",
        run: () => useUiStore.getState().setThemePreference("system"),
      },
      {
        id: "theme-light",
        group: "Appearance",
        label: "Theme: light",
        run: () => useUiStore.getState().setThemePreference("light"),
      },
      {
        id: "theme-dark",
        group: "Appearance",
        label: "Theme: dark",
        run: () => useUiStore.getState().setThemePreference("dark"),
      },
    ],
    [navigate],
  );
  usePaletteActions("global", provider);
}

function Palette() {
  const open = usePaletteStore((s) => s.open);
  const setOpen = usePaletteStore((s) => s.setOpen);
  const providers = usePaletteStore((s) => s.providers);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const maps = useMaps({ view: "active", sort: "updated_desc", q: "" });
  const topics = useTopicSearch(open && query.trim().length >= 2 ? query : "");

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  const rows = useMemo(() => {
    const close = (fn: () => void) => () => {
      setOpen(false);
      fn();
    };
    const actions = Object.values(providers).flatMap((p) => p());
    const scored = actions
      .map((a) => ({
        a,
        s: Math.max(
          matchScore(query, a.label),
          matchScore(query, `${a.keywords ?? ""} ${a.group}`) - 50,
        ),
      }))
      .filter(({ s }) => s >= 0)
      .sort((x, y) => y.s - x.s);
    const out: Row[] = scored.slice(0, query ? 12 : 40).map(({ a }) => ({
      id: `a:${a.id}`,
      label: a.label,
      hint: a.group,
      keys: a.keys,
      icon: "action",
      run: close(a.run),
    }));
    const mapRows = (maps.data ?? [])
      .map((m) => ({ m, s: matchScore(query, m.title) }))
      .filter(({ s }) => s >= 0)
      .sort((x, y) => y.s - x.s)
      .slice(0, query ? 8 : 5)
      .map(({ m }): Row => ({
        id: `m:${m.id}`,
        label: m.title,
        hint: "Map",
        icon: "map",
        run: close(() => navigate(`/maps/${m.id}`)),
      }));
    const topicRows = (topics.data ?? []).map((h): Row => ({
      id: `t:${h.sheet_id}:${h.topic_id}:${h.file ?? ""}`,
      label: h.file ? `${h.file}${h.text ? `: ${h.text}` : ""}` : h.text,
      hint: `${h.map_title} · ${h.sheet_title}`,
      icon: "topic",
      run: close(() =>
        navigate(`/maps/${h.map_id}?sheet=${h.sheet_id}&topic=${encodeURIComponent(h.topic_id)}`),
      ),
    }));
    const capture: Row[] = query.trim()
      ? [
          {
            id: "capture",
            label: `Capture “${query.trim()}”`,
            hint: "Add it to your Inbox map",
            icon: "capture",
            run: () => usePaletteStore.getState().openCapture(query.trim()),
          },
        ]
      : [];
    return query ? [...out, ...mapRows, ...topicRows, ...capture] : [...mapRows, ...out];
  }, [providers, query, maps.data, topics.data, navigate, setOpen]);

  useEffect(() => setActive(0), [query]);
  const current = rows[Math.min(active, rows.length - 1)];

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(rows.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      current.run();
    }
  };

  useEffect(() => {
    if (!current) return;
    document.getElementById(`palette-${current.id}`)?.scrollIntoView?.({ block: "nearest" });
  }, [current]);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40" />
        <Dialog.Content
          className="card fixed left-1/2 top-[12%] z-50 flex max-h-[70vh] w-[min(38rem,94vw)] -translate-x-1/2 flex-col overflow-hidden shadow-xl"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <input
            className="w-full border-b border-slate-200 bg-transparent px-4 py-3 text-base outline-hidden dark:border-slate-800"
            placeholder="Type a command, a map or a topic…"
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={current ? `palette-${current.id}` : undefined}
            aria-label="Search commands, maps and topics"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <ul
            id="palette-list"
            role="listbox"
            aria-label="Results"
            className="min-h-0 flex-1 overflow-y-auto p-1"
          >
            {rows.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-slate-500">Nothing matches.</li>
            )}
            {rows.map((r, i) => {
              const Icon = ICONS[r.icon];
              const selected = r === current;
              return (
                <li
                  key={r.id}
                  id={`palette-${r.id}`}
                  role="option"
                  aria-selected={selected}
                  className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm ${
                    selected ? "bg-slate-100 dark:bg-slate-800" : ""
                  }`}
                  onMouseMove={() => setActive(i)}
                  onClick={r.run}
                >
                  <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{r.label}</span>
                  {r.hint && (
                    <span className="shrink-0 truncate text-xs text-slate-500 dark:text-slate-400">
                      {r.hint}
                    </span>
                  )}
                  {r.keys && (
                    <kbd className="shrink-0 rounded-sm border border-slate-300 px-1.5 text-[11px] text-slate-500 dark:border-slate-600">
                      {formatCombo(r.keys)}
                    </kbd>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="border-t border-slate-200 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            ↑↓ to move, Enter to run, Esc to close
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Signedin() {
  useGlobalActions();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        const s = usePaletteStore.getState();
        s.setOpen(!s.open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <Palette />
      <QuickCapture />
    </>
  );
}

/** Mounted once for the whole app; does nothing until someone is signed in. */
export function CommandPalette() {
  const { data: user } = useMe();
  return user ? <Signedin /> : null;
}
