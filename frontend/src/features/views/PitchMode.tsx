/**
 * Full-screen presentation of the sheet. The camera glides from slide to slide; the slide
 * list (reorder, hide, reset) is edited in place and saved with the map.
 */
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ListOrdered,
  RotateCcw,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Viewport } from "@/canvas/canvasStore";
import { MapScene } from "@/canvas/MapScene";
import { buildMapLook } from "@/canvas/mapLook";
import { getMeasure } from "@/canvas/sharedMeasure";
import { layout } from "@/layout";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";
import type { PitchSlide } from "@/types/sheet";
import {
  effectiveSlides,
  fitViewport,
  moveSlide,
  slideFocus,
  slideTitle,
  stepSlide,
} from "./pitch";
import { RecordButton } from "./RecordButton";
import { stopPitch } from "./viewCommands";

const DURATION = 650;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/** World point at the stage centre, for smooth camera moves. */
const centreOf = (v: Viewport, w: number, h: number) => ({
  cx: (w / 2 - v.x) / v.k,
  cy: (h / 2 - v.y) / v.k,
});

export function PitchMode() {
  const sheet = useDocStore((s) => s.sheet);
  const mapTitle = sheet ? (sheet.topics[sheet.rootTopicId]?.title ?? "Map") : "Map";
  const colorMode = useUiStore((s) => s.colorMode);
  const stageRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [index, setIndex] = useState(0);
  const [railOpen, setRailOpen] = useState(false);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const current = useRef<Viewport | null>(null);

  const look = useMemo(
    () => (sheet ? buildMapLook(sheet, colorMode, getMeasure()) : null),
    [sheet, colorMode],
  );
  const result = useMemo(
    () => (sheet && look ? layout(sheet, look.measure, look.options) : null),
    [sheet, look],
  );
  const slides = useMemo(() => (sheet ? effectiveSlides(sheet) : []), [sheet]);

  // Start on the first visible slide; keep the index valid as slides change.
  const safeIndex = Math.min(index, Math.max(slides.length - 1, 0));
  const shown = slides[safeIndex]?.hidden ? stepSlide(slides, safeIndex, 1) : safeIndex;
  const slide = slides[shown];

  const focus = useMemo(
    () => (sheet && result && slide ? slideFocus(sheet, result, slide.topicId) : null),
    [sheet, result, slide],
  );
  const dimmed = useMemo(() => {
    if (!focus?.ids || !result) return undefined;
    const out = new Set<string>();
    for (const id of result.boxes.keys()) if (!focus.ids.has(id)) out.add(id);
    return out;
  }, [focus, result]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Glide the camera to the slide.
  const target = focus && size.width ? fitViewport(focus.bounds, size) : null;
  const tx = target?.x;
  const ty = target?.y;
  const tk = target?.k;
  useEffect(() => {
    if (tx === undefined || ty === undefined || tk === undefined) return;
    const to = { x: tx, y: ty, k: tk };
    const from = current.current;
    const apply = (v: Viewport) => {
      current.current = v;
      setViewport(v);
    };
    if (!from || prefersReducedMotion()) {
      apply(to);
      return;
    }
    const a = centreOf(from, size.width, size.height);
    const b = centreOf(to, size.width, size.height);
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = ease(Math.min(1, (now - t0) / DURATION));
      const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * t);
      const cx = a.cx + (b.cx - a.cx) * t;
      const cy = a.cy + (b.cy - a.cy) * t;
      apply({ k, x: size.width / 2 - cx * k, y: size.height / 2 - cy * k });
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [tx, ty, tk, size.width, size.height]);

  // Keyboard: capture so the editor underneath never sees these keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inRail = e.target instanceof Element && !!e.target.closest("[data-pitch-rail]");
      if (inRail && (e.key === "Enter" || e.key === " ")) return;
      const next = ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key);
      const prev = ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key);
      if (next || prev) {
        e.preventDefault();
        e.stopPropagation();
        setIndex((i) => stepSlide(slides, Math.min(i, slides.length - 1), next ? 1 : -1));
      } else if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        const order = e.key === "Home" ? slides : [...slides].reverse();
        const first = order.findIndex((s) => !s.hidden);
        if (first >= 0) setIndex(e.key === "Home" ? first : slides.length - 1 - first);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        stopPitch();
      } else if (e.key.toLowerCase() === "l" && !e.metaKey && !e.ctrlKey) {
        e.stopPropagation();
        setRailOpen((o) => !o);
      } else if (!e.metaKey && !e.ctrlKey) {
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [slides]);

  if (!sheet || !result || !look) return null;

  const saveSlides = (next: PitchSlide[]) =>
    useDocStore.getState().commit("Edit slides", (d) => {
      d.pitch.slides = next;
    });
  const visibleCount = slides.filter((s) => !s.hidden).length;
  const position = slides.slice(0, shown + 1).filter((s) => !s.hidden).length;
  const btn =
    "flex h-9 w-9 items-center justify-center rounded-full text-slate-600 hover:bg-black/5 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-white/10";

  return (
    <div
      className="fixed inset-0 z-50 flex"
      style={{ background: look.background }}
      role="dialog"
      aria-modal="true"
      aria-label="Presentation"
      data-testid="pitch-mode"
    >
      {railOpen && (
        <aside
          className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-white/95 dark:border-slate-800 dark:bg-slate-900/95"
          data-pitch-rail
          aria-label="Slides"
        >
          <div className="flex items-center justify-between px-3 py-2">
            <h2 className="text-sm font-semibold">Slides</h2>
            <button
              className="btn-ghost h-7 gap-1 px-2 text-xs"
              onClick={() => {
                saveSlides([]);
                setIndex(0);
              }}
              title="Rebuild the slides from the map"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
          <ol className="flex-1 overflow-y-auto px-2 pb-3">
            {slides.map((s, i) => (
              <li
                key={s.id}
                className={`group mb-1 flex items-center gap-1 rounded-md px-2 py-1.5 text-sm ${
                  i === shown
                    ? "bg-brand-50 dark:bg-brand-900/30"
                    : "hover:bg-slate-50 dark:hover:bg-slate-800"
                } ${s.hidden ? "opacity-50" : ""}`}
                data-slide={s.topicId}
              >
                <span className="w-5 text-xs tabular-nums text-slate-400">{i + 1}</span>
                <button
                  className={`min-w-0 flex-1 truncate text-left ${s.hidden ? "line-through" : ""}`}
                  onClick={() => !s.hidden && setIndex(i)}
                  disabled={s.hidden}
                >
                  {slideTitle(sheet, s)}
                </button>
                <button
                  className="rounded-sm p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-slate-200"
                  onClick={() => saveSlides(moveSlide(slides, i, -1))}
                  disabled={i === 0}
                  aria-label={`Move “${slideTitle(sheet, s)}” up`}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  className="rounded-sm p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-slate-200"
                  onClick={() => saveSlides(moveSlide(slides, i, 1))}
                  disabled={i === slides.length - 1}
                  aria-label={`Move “${slideTitle(sheet, s)}” down`}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  className="rounded-sm p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  onClick={() =>
                    saveSlides(slides.map((x, j) => (j === i ? { ...x, hidden: !x.hidden } : x)))
                  }
                  aria-label={
                    s.hidden ? `Show “${slideTitle(sheet, s)}”` : `Hide “${slideTitle(sheet, s)}”`
                  }
                  aria-pressed={s.hidden}
                >
                  {s.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </li>
            ))}
          </ol>
        </aside>
      )}
      <div ref={stageRef} className="relative min-w-0 flex-1 overflow-hidden">
        {viewport && (
          <svg className="block h-full w-full select-none" aria-hidden="true">
            <MapScene
              sheet={sheet}
              result={result}
              look={look}
              viewport={viewport}
              dimmed={dimmed}
              readOnly
            />
          </svg>
        )}
        <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-white/90 px-2 py-1 shadow-lg backdrop-blur-sm dark:bg-slate-900/90">
          <button
            className={btn}
            onClick={() => setRailOpen((o) => !o)}
            aria-label={railOpen ? "Hide slide list" : "Show slide list"}
            aria-pressed={railOpen}
            title="Slides (L)"
          >
            <ListOrdered className="h-4 w-4" />
          </button>
          <button
            className={btn}
            onClick={() => setIndex(stepSlide(slides, shown, -1))}
            disabled={stepSlide(slides, shown, -1) === shown}
            aria-label="Previous slide"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="min-w-40 max-w-72 px-2 text-center" aria-live="polite">
            <div className="truncate text-sm font-medium" data-testid="pitch-title">
              {slide ? slideTitle(sheet, slide) : "No slides"}
            </div>
            <div className="text-[11px] tabular-nums text-slate-500">
              {position} / {visibleCount}
            </div>
          </div>
          <button
            className={btn}
            onClick={() => setIndex(stepSlide(slides, shown, 1))}
            disabled={stepSlide(slides, shown, 1) === shown}
            aria-label="Next slide"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <RecordButton className={btn} title={mapTitle} />
          <button
            className={btn}
            onClick={stopPitch}
            aria-label="End presentation"
            title="End (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
