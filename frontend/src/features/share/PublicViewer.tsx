/**
 * The public, read-only viewer for a share link (/s/:token): pan, zoom and switch sheets,
 * with no editing. A password-protected link asks for its password first.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Maximize, Minus, Plus } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/api/client";
import { getPublicMap, type PublicMap, shareUrl, unlockPublicMap } from "@/api/share";
import { Logo } from "@/components/Logo";
import { ThemeMenu } from "@/components/ThemeMenu";
import { MAX_ZOOM, MIN_ZOOM, useCanvasStore } from "@/canvas/canvasStore";
import { MapScene } from "@/canvas/MapScene";
import { buildMapLook } from "@/canvas/mapLook";
import { getMeasure } from "@/canvas/sharedMeasure";
import { wheelZoomFactor } from "@/canvas/wheel";
import { layout } from "@/layout";
import { useUiStore } from "@/store/uiStore";

/** `embed`: shown inside another site's page (`?embed=1`): the map only, and a link out. */
export function PublicViewer({ token, embed = false }: { token: string; embed?: boolean }) {
  const query = useQuery<PublicMap, Error>({
    queryKey: ["public", token],
    queryFn: () => getPublicMap(token),
    retry: false,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (query.data) document.title = `${query.data.title} · MindForge`;
  }, [query.data]);

  if (query.isLoading) return <Centered>Opening map…</Centered>;
  const err = query.error;
  if (err instanceof ApiError && err.code === "password_required") {
    if (embed) {
      return (
        <Centered>
          <p className="font-semibold">This map is password protected</p>
          <a
            className="btn-primary mt-4"
            href={shareUrl(token)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open it to enter the password <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
        </Centered>
      );
    }
    return <PasswordPrompt token={token} />;
  }
  if (err || !query.data) {
    return (
      <Centered>
        <p className="text-lg font-semibold">This link isn&apos;t available</p>
        <p className="mt-1 text-sm text-slate-500">
          {err instanceof ApiError && err.status !== 404
            ? err.message
            : "It may have expired or been turned off by its owner."}
        </p>
      </Centered>
    );
  }
  return <Viewer map={query.data} token={token} embed={embed} />;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
      <Logo />
      <div className="mt-6 text-slate-700 dark:text-slate-200">{children}</div>
    </div>
  );
}

function PasswordPrompt({ token }: { token: string }) {
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unlockPublicMap(token, password);
      await qc.invalidateQueries({ queryKey: ["public", token] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't check the password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Centered>
      <form onSubmit={(e) => void submit(e)} className="card w-[min(90vw,22rem)] space-y-3 p-6">
        <p className="font-semibold">This map is protected</p>
        <p className="text-sm text-slate-500">Enter the password you were given.</p>
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          aria-label="Password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary w-full" disabled={busy || !password}>
          {busy ? "Checking…" : "View map"}
        </button>
      </form>
    </Centered>
  );
}

function Viewer({ map, token, embed }: { map: PublicMap; token: string; embed: boolean }) {
  const [sheetIndex, setSheetIndex] = useState(0);
  const sheet = map.sheets[Math.min(sheetIndex, map.sheets.length - 1)];
  const colorMode = useUiStore((s) => s.colorMode);
  const content = sheet?.content;
  const look = useMemo(
    () => (content ? buildMapLook(content, colorMode, getMeasure()) : null),
    [content, colorMode],
  );
  const result = useMemo(
    () => (content && look ? layout(content, look.measure, look.options) : null),
    [content, look],
  );
  const viewport = useCanvasStore((s) => s.viewport);
  const box = useRef<HTMLDivElement>(null);

  // Keep the shared canvas store's size and layout in step so zoom and fit work.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      useCanvasStore.getState().setSize(el.clientWidth, el.clientHeight);
    });
    observer.observe(el);
    useCanvasStore.getState().setSize(el.clientWidth, el.clientHeight);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!result) return;
    const store = useCanvasStore.getState();
    store.setLayout(result);
    store.fitToScreen();
  }, [result, sheet?.id]);

  useWheelAndPointerPan(box);

  if (!content || !look || !result) return <Centered>This map has no sheets.</Centered>;

  return (
    <div className="flex h-screen flex-col">
      {embed ? null : (
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-2 dark:border-slate-800">
          <Logo />
          <h1 className="min-w-0 flex-1 truncate font-semibold">{map.title}</h1>
          <span className="hidden rounded-sm bg-slate-100 px-2 py-0.5 text-xs text-slate-600 sm:inline dark:bg-slate-800 dark:text-slate-300">
            View only
          </span>
          <ThemeMenu />
        </header>
      )}
      <main
        ref={box}
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden"
        style={{ background: look.background, cursor: "grab" }}
        aria-label={`Map: ${sheet.title}`}
      >
        <svg className="block h-full w-full" role="img" aria-label={sheet.title}>
          <MapScene sheet={content} result={result} look={look} viewport={viewport} readOnly />
        </svg>
        {embed && (
          <a
            href={shareUrl(token)}
            target="_blank"
            rel="noopener noreferrer"
            className="card absolute left-3 top-3 flex max-w-[70%] items-center gap-2 rounded-full py-1 pl-1 pr-3 text-xs font-semibold shadow-card"
            title="Open in MindForge"
          >
            <Logo size={22} />
            <span className="truncate">{map.title}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        )}
        <ViewerZoom />
      </main>
      {map.sheets.length > 1 && (
        <nav
          className="flex gap-1 overflow-x-auto border-t border-slate-200 px-2 py-1 dark:border-slate-800"
          aria-label="Sheets"
        >
          {map.sheets.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-current={i === sheetIndex ? "page" : undefined}
              className={`rounded-md px-3 py-1 text-sm ${
                i === sheetIndex
                  ? "bg-slate-100 font-medium dark:bg-slate-800"
                  : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-900"
              }`}
              onClick={() => setSheetIndex(i)}
            >
              {s.title}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

function ViewerZoom() {
  const k = useCanvasStore((s) => s.viewport.k);
  const { zoomAt, fitToScreen } = useCanvasStore.getState();
  return (
    <div className="card absolute bottom-4 right-4 flex items-center gap-1 p-1 shadow-sm">
      <button
        type="button"
        className="btn-ghost px-2"
        aria-label="Zoom out"
        disabled={k <= MIN_ZOOM}
        onClick={() => zoomAt(1 / 1.2)}
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="w-12 text-center text-xs tabular-nums">{Math.round(k * 100)}%</span>
      <button
        type="button"
        className="btn-ghost px-2"
        aria-label="Zoom in"
        disabled={k >= MAX_ZOOM}
        onClick={() => zoomAt(1.2)}
      >
        <Plus className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="btn-ghost px-2"
        aria-label="Fit to screen"
        onClick={() => fitToScreen()}
      >
        <Maximize className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Drag to pan (mouse or one finger), pinch or Ctrl/⌘+wheel to zoom, wheel to pan. */
function useWheelAndPointerPan(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const store = () => useCanvasStore.getState();
    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const p = local(e);
        store().zoomAt(wheelZoomFactor(e), p.x, p.y);
      } else {
        store().panBy(-e.deltaX, -e.deltaY);
      }
    };
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: number | null = null;
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest("button")) return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      pinch = pointers.size === 2 ? spread() : null;
      el.style.cursor = "grabbing";
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const next = local(e);
      pointers.set(e.pointerId, next);
      if (pointers.size === 1) {
        store().panBy(next.x - prev.x, next.y - prev.y);
      } else if (pointers.size === 2 && pinch) {
        const now = spread();
        const [a, b] = [...pointers.values()];
        if (now > 0 && a && b) store().zoomAt(now / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch = now;
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = pointers.size === 2 ? spread() : null;
      if (pointers.size === 0) el.style.cursor = "grab";
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };
  }, [ref]);
}
