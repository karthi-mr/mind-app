/**
 * SVG canvas: renders the laid-out sheet and owns pointer/keyboard interaction
 * (select, marquee, drag-to-reparent, pan, zoom, type-to-edit, clipboard).
 */
import { useNavigate } from "react-router-dom";
import {
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  copySelection,
  cutSelection,
  dropTopics,
  finishLinking,
  pasteStyleOnto,
  pasteText,
  runCommand,
  setCollapsed,
} from "@/features/editor/commands";
import { activateIndicator } from "@/features/editor/contentActions";
import { DEFAULT_KEYMAP } from "@/features/editor/keymap";
import { addFilesToTopic, defaultFileTarget } from "@/features/editor/uploads";
import { isMac, isTypingTarget, resolveCommand } from "@/hooks/hotkeys";
import { layout, type Box } from "@/layout";
import { getMeasure, resetMeasure } from "./sharedMeasure";
import type { IndicatorKind } from "@/store/contentOps";
import { resizeImage } from "@/store/contentOps";
import { updateRelationship } from "@/store/extrasOps";
import { isFloatingTopic, setOffset } from "@/store/topicOps";
import { useUiStore } from "@/store/uiStore";
import { useDocStore } from "@/store/documentStore";
import { subtreeIds, topLevelOnly } from "@/store/topicOps";
import { reportPresence } from "@/features/live/connection";
import { LiveCursors } from "@/features/live/LiveCursors";
import { screenToWorld, useCanvasStore } from "./canvasStore";
import { computeDrop, type DropTarget } from "./dnd";
import { LinkPreview } from "./ExtrasLayer";
import { MapScene, type Highlight } from "./MapScene";
import { Minimap } from "./Minimap";
import { CanvasChips } from "@/features/views/CanvasChips";
import { drilledSheet, filterMatches, findMatches } from "@/features/views/search";
import { filterActive, useViewStore } from "@/features/views/viewStore";
import { buildMapLook } from "./mapLook";
import { NotePreview, type NoteHover } from "./NotePreview";
import { TopicEditor } from "./TopicEditor";
import { wheelZoomFactor } from "./wheel";

const DRAG_THRESHOLD = 4;

/**
 * Sheet (and drill-down) the viewport was last set up for. Module-level so switching to
 * another view and back keeps the user's pan and zoom.
 */
let initialisedView: string | null = null;

const CULL_MARGIN = 200;

type Gesture =
  | { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
  // One finger down: a tap runs `onTap`; moving further than a tap pans.
  | { kind: "touch"; sx: number; sy: number; onTap: () => void }
  | { kind: "pinch"; distance: number; x: number; y: number }
  | { kind: "press"; id: string; sx: number; sy: number; deferSelect: boolean; nudge: boolean }
  | { kind: "drag"; ids: string[]; origin: { x: number; y: number } }
  | { kind: "nudge"; id: string; sx: number; sy: number; start: { x: number; y: number } }
  | { kind: "marquee"; start: { x: number; y: number }; base: string[] }
  | { kind: "resize"; id: string; sx: number; width: number }
  | { kind: "relHandle"; id: string; index: 0 | 1 };

/** A finger wobbles more than a mouse before it means to move. */
const TOUCH_THRESHOLD = 10;
const DOUBLE_TAP_MS = 350;

interface DragView {
  ids: string[];
  /** Every dragged topic is already floating: dropping on empty canvas just moves them. */
  floating: boolean;
  point: { x: number; y: number };
  target: DropTarget | null;
}

const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function rectFrom(a: { x: number; y: number }, b: { x: number; y: number }): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

export function MapCanvas() {
  const fullSheet = useDocStore((s) => s.sheet);
  const drillRoot = useViewStore((s) => s.drillRoot);
  const filter = useViewStore((s) => s.filter);
  const find = useViewStore((s) => s.find);
  const zen = useViewStore((s) => s.zen);
  // Drilled into a branch, only that branch is laid out, with its topic in the centre.
  const sheet = useMemo(
    () => (fullSheet ? drilledSheet(fullSheet, drillRoot) : null),
    [fullSheet, drillRoot],
  );
  const sheetId = useDocStore((s) => s.sheetId);
  const selection = useDocStore((s) => s.selection);
  const editingId = useDocStore((s) => s.editingId);
  const item = useDocStore((s) => s.item);
  const linking = useCanvasStore((s) => s.linking);
  const painting = useUiStore((s) => s.painter !== null);
  const editingSeed = useDocStore((s) => s.editingSeed);
  const viewport = useCanvasStore((s) => s.viewport);
  const size = useCanvasStore((s) => s.size);
  const colorMode = useUiStore((s) => s.colorMode);

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const lastTap = useRef({ id: "", at: 0 });
  const space = useRef({ down: false, panned: false });
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [drag, setDrag] = useState<DragView | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [noteHover, setNoteHover] = useState<NoteHover | null>(null);
  const [fileOver, setFileOver] = useState(false);
  const [fontEpoch, setFontEpoch] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts) return;
    const bump = () => {
      resetMeasure();
      setFontEpoch((n) => n + 1);
    };
    fonts.addEventListener("loadingdone", bump);
    return () => fonts.removeEventListener("loadingdone", bump);
  }, []);

  // fontEpoch forces a fresh measurement after web fonts arrive.
  const look = useMemo(
    () => (sheet ? buildMapLook(sheet, colorMode, getMeasure()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet, colorMode, fontEpoch],
  );
  const result = useMemo(
    () => (sheet && look ? layout(sheet, look.measure, look.options) : null),
    [sheet, look],
  );
  const theme = look?.theme.ui;

  // Publish the layout for commands (navigation, fit to screen…).
  useEffect(() => {
    if (result) useCanvasStore.getState().setLayout(result);
  }, [result]);

  // Track the container size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => useCanvasStore.getState().setSize(el.clientWidth, el.clientHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Initial view per sheet: central topic in the middle at 100%, or fit if the map is larger.
  useEffect(() => {
    const key = `${sheetId}:${drillRoot ?? ""}`;
    if (!result || !sheetId || size.width === 0 || initialisedView === key) return;
    initialisedView = key;
    const c = useCanvasStore.getState();
    c.setViewport({ x: size.width / 2, y: size.height / 2, k: 1 });
    if (result.bounds.width > size.width - 96 || result.bounds.height > size.height - 96) {
      c.fitToScreen();
      if (useCanvasStore.getState().viewport.k > 1) c.zoomTo(1);
    }
    containerRef.current?.focus();
  }, [result, sheetId, drillRoot, size.width, size.height]);

  // Keep the selected topic on screen when it grows (new content) or the canvas shrinks
  // (inspector opened). Panning doesn't change either, so this never fights the user.
  const focusId = selection.length === 1 ? (selection[0] as string) : null;
  const focusBox = focusId ? result?.boxes.get(focusId) : undefined;
  const focusKey = focusBox ? `${focusId}:${focusBox.width}x${focusBox.height}` : "";
  const sizeKey = `${size.width}x${size.height}`;
  const lastFocus = useRef({ focusKey: "", sizeKey: "" });
  useEffect(() => {
    const prev = lastFocus.current;
    lastFocus.current = { focusKey, sizeKey };
    if (!focusBox || size.width === 0) return;
    const sameTopic = prev.focusKey.split(":")[0] === focusId;
    const grew = sameTopic && prev.focusKey !== focusKey;
    const resized = prev.sizeKey !== "" && prev.sizeKey !== sizeKey;
    if (grew || resized) useCanvasStore.getState().ensureVisible(focusBox);
  }, [focusKey, sizeKey, focusBox, focusId, size.width]);

  // Keep a newly edited topic on screen.
  useEffect(() => {
    const box = editingId ? result?.boxes.get(editingId) : undefined;
    if (box) useCanvasStore.getState().ensureVisible(box);
  }, [editingId, result]);

  // Wheel: pan, or zoom with Ctrl/⌘ (trackpad pinch arrives as ctrl+wheel). Needs passive: false.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = useCanvasStore.getState();
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        c.zoomAt(wheelZoomFactor(e), e.clientX - rect.left, e.clientY - rect.top);
      } else {
        c.panBy(-e.deltaX, -e.deltaY);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Clipboard: native events so the system clipboard works (plain-text outline).
  useEffect(() => {
    const active = () => document.activeElement === containerRef.current;
    const onCopy = (e: ClipboardEvent) => {
      if (!active()) return;
      const text = copySelection();
      if (text !== null) {
        e.clipboardData?.setData("text/plain", text);
        e.preventDefault();
      }
    };
    const onCut = (e: ClipboardEvent) => {
      if (!active()) return;
      const text = cutSelection();
      if (text !== null) {
        e.clipboardData?.setData("text/plain", text);
        e.preventDefault();
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!active()) return;
      const files = [...(e.clipboardData?.files ?? [])];
      const target = defaultFileTarget();
      if (files.length && target) {
        e.preventDefault();
        void addFilesToTopic(target, files);
        return;
      }
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (text.trim()) {
        pasteText(text);
        e.preventDefault();
      }
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
    };
  }, []);

  const focusCanvas = useCallback(() => containerRef.current?.focus({ preventScroll: true }), []);

  // ---- pointer -----------------------------------------------------------------------------

  const toWorld = (e: { clientX: number; clientY: number }) => {
    const rect = svgRef.current?.getBoundingClientRect();
    return screenToWorld(viewport, e.clientX - (rect?.left ?? 0), e.clientY - (rect?.top ?? 0));
  };

  /** Where two fingers are: their distance apart and the point between them. */
  const pinchOf = () => {
    const [a, b] = [...touches.current.values()];
    const rect = svgRef.current?.getBoundingClientRect();
    if (!a || !b) return null;
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      x: (a.x + b.x) / 2 - (rect?.left ?? 0),
      y: (a.y + b.y) / 2 - (rect?.top ?? 0),
    };
  };

  /** A finger tapped a topic: select it; twice in a row edits it. */
  const tapTopic = (id: string) => {
    const doc = useDocStore.getState();
    const now = Date.now();
    const twice = lastTap.current.id === id && now - lastTap.current.at < DOUBLE_TAP_MS;
    lastTap.current = twice ? { id: "", at: 0 } : { id, at: now };
    doc.select([id]);
    if (twice) doc.startEditing(id);
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (useDocStore.getState().editingId) return;
    const touch = e.pointerType === "touch";
    if (touch) {
      // No imitation mouse events afterwards: they'd take focus from the text editor.
      e.preventDefault();
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size > 1) {
        // A second finger always means pinch; whatever the first one began is dropped.
        const pinch = pinchOf();
        gesture.current = pinch && touches.current.size === 2 ? { kind: "pinch", ...pinch } : null;
        setDrag(null);
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }
    focusCanvas();
    const target = e.target as Element;
    const v = useCanvasStore.getState().viewport;

    if (e.button === 1 || (e.button === 0 && space.current.down)) {
      e.preventDefault();
      space.current.panned = true;
      gesture.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;

    const owner = target.closest("[data-topic-id]")?.getAttribute("data-topic-id");
    const resize = target.closest("[data-image-resize]");
    if (resize && owner) {
      const width = useDocStore.getState().sheet?.topics[owner]?.image?.width ?? 0;
      gesture.current = { kind: "resize", id: owner, sx: e.clientX, width };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const indicator = target.closest("[data-indicator]");
    if (indicator && owner) {
      setNoteHover(null);
      activateIndicator(owner, indicator.getAttribute("data-indicator") as IndicatorKind, navigate);
      return;
    }
    if (target.closest("[data-marker]") && owner) {
      useDocStore.getState().select([owner]);
      useUiStore.getState().openInspector("topic", "markers");
      return;
    }

    const doc0 = useDocStore.getState();
    const linking = useCanvasStore.getState().linking;
    const hitTopic = target.closest("[data-topic-id]")?.getAttribute("data-topic-id");
    if (linking) {
      if (hitTopic) finishLinking(hitTopic);
      else useCanvasStore.getState().setLinking(null);
      return;
    }
    const painter = useUiStore.getState().painter;
    if (painter && hitTopic) {
      doc0.select([hitTopic]);
      pasteStyleOnto([hitTopic], painter.style);
      if (!painter.sticky && !e.shiftKey) useUiStore.getState().setPainter(null);
      return;
    }
    const handle = target.closest("[data-rel-handle]");
    const relEl = target.closest("[data-relationship-id]");
    if (handle && relEl) {
      gesture.current = {
        kind: "relHandle",
        id: relEl.getAttribute("data-relationship-id") as string,
        index: handle.getAttribute("data-rel-handle") === "1" ? 1 : 0,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (relEl) {
      doc0.selectItem({
        kind: "relationship",
        id: relEl.getAttribute("data-relationship-id") as string,
      });
      return;
    }
    const boundaryEl = target.closest("[data-boundary-id]");
    if (touch && !target.closest("[data-toggle-id]")) {
      // One finger pans, wherever it starts. Only a topic that's already selected can be
      // dragged, so moving around the map never rearranges it by accident.
      if (!hitTopic || !doc0.selection.includes(hitTopic)) {
        const boundaryId = boundaryEl?.getAttribute("data-boundary-id");
        gesture.current = {
          kind: "touch",
          sx: e.clientX,
          sy: e.clientY,
          onTap: () => {
            if (hitTopic) tapTopic(hitTopic);
            else if (boundaryId) doc0.selectItem({ kind: "boundary", id: boundaryId });
            else doc0.select([]);
          },
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    } else if (boundaryEl && !hitTopic) {
      doc0.selectItem({
        kind: "boundary",
        id: boundaryEl.getAttribute("data-boundary-id") as string,
      });
      return;
    }

    const toggle = target.closest("[data-toggle-id]");
    if (toggle) {
      const id = toggle.getAttribute("data-toggle-id") as string;
      setCollapsed(id, !useDocStore.getState().sheet?.topics[id]?.collapsed);
      return;
    }

    const doc = useDocStore.getState();
    const additive = e.shiftKey || (isMac ? e.metaKey : e.ctrlKey);
    const topicEl = target.closest("[data-topic-id]");
    if (topicEl) {
      const id = topicEl.getAttribute("data-topic-id") as string;
      const alreadySelected = doc.selection.includes(id);
      if (additive) doc.select([id], "toggle");
      else if (!alreadySelected) doc.select([id]);
      gesture.current = {
        kind: "press",
        id,
        sx: e.clientX,
        sy: e.clientY,
        deferSelect: alreadySelected && !additive,
        nudge: e.altKey,
      };
    } else {
      if (!additive) doc.select([]);
      gesture.current = { kind: "marquee", start: toWorld(e), base: additive ? doc.selection : [] };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (gesture.current?.kind === "pinch") {
      const before = gesture.current;
      const now = pinchOf();
      if (!now) return;
      const c = useCanvasStore.getState();
      c.panBy(now.x - before.x, now.y - before.y);
      c.zoomAt(now.distance / before.distance, now.x, now.y);
      gesture.current = { kind: "pinch", ...now };
      return;
    }
    reportPresence({ cursor: toWorld(e) });
    const linking = useCanvasStore.getState().linking;
    if (linking) useCanvasStore.getState().setLinking({ ...linking, point: toWorld(e) });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "touch") {
      if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < TOUCH_THRESHOLD) return;
      const v = useCanvasStore.getState().viewport;
      gesture.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y };
      return;
    }
    const doc = useDocStore.getState();
    if (g.kind === "relHandle") {
      const geom = result?.relationships.find((r) => r.id === g.id);
      if (!geom) return;
      const p = toWorld(e);
      const [a, b] = geom.anchors;
      const points = [
        { x: geom.c1.x - a.x, y: geom.c1.y - a.y },
        { x: geom.c2.x - b.x, y: geom.c2.y - b.y },
      ];
      points[g.index] =
        g.index === 0 ? { x: p.x - a.x, y: p.y - a.y } : { x: p.x - b.x, y: p.y - b.y };
      doc.commit(
        "Bend relationship",
        (d) => updateRelationship(d, g.id, { controlPoints: points }),
        undefined,
        {
          coalesce: `rel-curve:${g.id}`,
        },
      );
      return;
    }
    if (g.kind === "resize") {
      const k = useCanvasStore.getState().viewport.k;
      const width = g.width + (e.clientX - g.sx) / k;
      doc.commit("Resize image", (d) => resizeImage(d, g.id, width), undefined, {
        coalesce: `image-size:${g.id}`,
      });
      return;
    }
    if (g.kind === "pan") {
      const v = useCanvasStore.getState().viewport;
      useCanvasStore
        .getState()
        .setViewport({ ...v, x: g.vx + e.clientX - g.sx, y: g.vy + e.clientY - g.sy });
      return;
    }
    if (g.kind === "nudge") {
      const k = useCanvasStore.getState().viewport.k;
      const offset = {
        x: g.start.x + (e.clientX - g.sx) / k,
        y: g.start.y + (e.clientY - g.sy) / k,
      };
      doc.commit("Nudge", (d) => setOffset(d, g.id, offset), undefined, {
        coalesce: `nudge-drag:${g.id}`,
      });
      return;
    }
    if (g.kind === "press") {
      const threshold = e.pointerType === "touch" ? TOUCH_THRESHOLD : DRAG_THRESHOLD;
      if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < threshold || !doc.sheet) return;
      const sheet = doc.sheet;
      const pressed = sheet.topics[g.id];
      // Alt + drag nudges an attached topic instead of moving it in the tree.
      if (g.nudge && pressed?.parentId) {
        const start = pressed.offset ?? { x: 0, y: 0 };
        gesture.current = { kind: "nudge", id: g.id, sx: g.sx, sy: g.sy, start: { ...start } };
        return;
      }
      const movable = topLevelOnly(sheet, doc.selection).filter(
        (id) => sheet.topics[id]?.parentId || isFloatingTopic(sheet, id),
      );
      if (movable.length === 0) {
        gesture.current = null;
        return;
      }
      const k = useCanvasStore.getState().viewport.k;
      const here = toWorld(e);
      const origin = { x: here.x - (e.clientX - g.sx) / k, y: here.y - (e.clientY - g.sy) / k };
      gesture.current = { kind: "drag", ids: movable, origin };
    }
    const cur = gesture.current;
    if (cur?.kind === "drag" && doc.sheet && result) {
      const point = toWorld(e);
      const sheet = doc.sheet;
      setDrag({
        ids: cur.ids,
        point,
        floating: cur.ids.every((id) => isFloatingTopic(sheet, id)),
        target: computeDrop(sheet, result, cur.ids, point),
      });
    } else if (cur?.kind === "marquee" && result) {
      const rect = rectFrom(cur.start, toWorld(e));
      setMarquee(rect);
      const hits = [...result.boxes].filter(([, b]) => intersects(rect, b)).map(([id]) => id);
      doc.select([...new Set([...cur.base, ...hits])]);
    }
  };

  const onPointerCancel = (e: PointerEvent<SVGSVGElement>) => {
    // The system took the finger (a call, a gesture of its own): finish nothing.
    if (e.pointerType !== "touch") return onPointerUp(e);
    touches.current.delete(e.pointerId);
    gesture.current = null;
    setDrag(null);
    setMarquee(null);
  };

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    gesture.current = null;
    touches.current.delete(e.pointerId);
    if (g?.kind === "pinch") {
      // One finger lifted: the other carries on panning.
      const [rest] = [...touches.current.values()];
      const v = useCanvasStore.getState().viewport;
      if (rest) gesture.current = { kind: "pan", sx: rest.x, sy: rest.y, vx: v.x, vy: v.y };
      return;
    }
    if (g?.kind === "touch") return g.onTap();
    if (g?.kind === "press" && e.pointerType === "touch") return tapTopic(g.id);
    if (g?.kind === "drag" && drag) {
      const t = drag.target;
      dropTopics(
        drag.ids,
        t ? { parentId: t.parentId, index: t.kind === "child" ? undefined : t.index } : null,
        g.origin,
        drag.point,
      );
    }
    if (g?.kind === "press" && g.deferSelect) useDocStore.getState().select([g.id]);
    setDrag(null);
    setMarquee(null);
  };

  // ---- hover previews and dropped files -----------------------------------------------------

  const onPointerOver = (e: PointerEvent<SVGSVGElement>) => {
    const el = (e.target as Element).closest('[data-indicator="notes"]');
    const owner = el?.closest("[data-topic-id]")?.getAttribute("data-topic-id");
    const container = containerRef.current?.getBoundingClientRect();
    if (!el || !owner || !container || gesture.current) return;
    const r = el.getBoundingClientRect();
    setNoteHover({ topicId: owner, x: r.left - container.left, y: r.bottom - container.top + 6 });
  };

  const onPointerOut = (e: PointerEvent<SVGSVGElement>) => {
    const from = (e.target as Element).closest('[data-indicator="notes"]');
    const to = (e.relatedTarget as Element | null)?.closest?.('[data-indicator="notes"]');
    if (from && from !== to) setNoteHover(null);
  };

  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes("Files");

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setFileOver(true);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setFileOver(false);
    const files = [...e.dataTransfer.files];
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-topic-id]");
    const target = under?.getAttribute("data-topic-id") ?? defaultFileTarget();
    if (!target || files.length === 0) return;
    useDocStore.getState().select([target]);
    void addFilesToTopic(target, files);
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest("[data-indicator],[data-marker],[data-image-resize]")) return;
    const topicEl = (e.target as Element).closest("[data-topic-id]");
    // A double tap has already opened the editor (see tapTopic).
    if (topicEl && !useDocStore.getState().editingId)
      useDocStore.getState().startEditing(topicEl.getAttribute("data-topic-id") as string);
  };

  // ---- keyboard ----------------------------------------------------------------------------

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isTypingTarget(e.target) || useDocStore.getState().editingId) return;
    const native = e.nativeEvent;
    if (e.code === "Space" || e.key === " ") {
      // Space alone toggles collapse on release; held while dragging, it pans.
      e.preventDefault();
      if (!e.repeat) {
        space.current = { down: true, panned: false };
        setSpaceHeld(true);
      }
      return;
    }
    const command = resolveCommand(DEFAULT_KEYMAP, native);
    if (command) {
      e.preventDefault();
      runCommand(command);
      return;
    }
    const doc = useDocStore.getState();
    const printable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (printable && doc.selection.length === 1) {
      e.preventDefault();
      doc.startEditing(doc.selection[0] as string, e.key);
    }
  };

  const onKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.code !== "Space" && e.key !== " ") return;
    if (space.current.down && !space.current.panned && !useDocStore.getState().editingId) {
      runCommand("toggleCollapse");
    }
    space.current = { down: false, panned: false };
    setSpaceHeld(false);
  };

  // ---- render ------------------------------------------------------------------------------

  const visible = useMemo(() => {
    if (!result || size.width === 0)
      return result ? new Set(result.boxes.keys()) : new Set<string>();
    const a = screenToWorld(viewport, -CULL_MARGIN, -CULL_MARGIN);
    const b = screenToWorld(viewport, size.width + CULL_MARGIN, size.height + CULL_MARGIN);
    const view = rectFrom(a, b);
    const ids = new Set<string>();
    for (const [id, box] of result.boxes) if (intersects(view, box)) ids.add(id);
    return ids;
  }, [result, viewport, size]);

  const selected = useMemo(() => new Set(selection), [selection]);
  const filtered = useMemo(
    () =>
      sheet && filterActive(filter) ? filterMatches(sheet, filter.markers, filter.labels) : null,
    [sheet, filter],
  );
  const dimmed = useMemo(() => {
    const out = new Set(drag && sheet ? drag.ids.flatMap((id) => subtreeIds(sheet, id)) : []);
    if (filtered && result)
      for (const id of result.boxes.keys()) if (!filtered.has(id)) out.add(id);
    return out;
  }, [drag, sheet, filtered, result]);
  const highlights = useMemo(() => {
    const out = new Map<string, Highlight>();
    if (!sheet || !find.open || !find.query) return out;
    const matches = findMatches(fullSheet ?? sheet, find.query, find.matchCase);
    matches.forEach((id) => out.set(id, "match"));
    const current = matches[find.index];
    if (current) out.set(current, "current");
    return out;
  }, [sheet, fullSheet, find.open, find.query, find.matchCase, find.index]);

  if (!sheet || !result || !look || !theme) return null;
  const focused = selection.length === 1 ? sheet.topics[selection[0] as string] : undefined;
  const editingBox = editingId ? result.boxes.get(editingId) : undefined;
  const editingMeasure = editingId ? result.measures.get(editingId) : undefined;
  const dropBox = drag?.target ? result.boxes.get(drag.target.targetId) : undefined;

  return (
    <div
      ref={containerRef}
      className="mf-surface relative h-full w-full overflow-hidden outline-none"
      style={{
        background: look.background,
        cursor: spaceHeld ? "grab" : linking ? "crosshair" : painting ? "copy" : undefined,
      }}
      tabIndex={0}
      role="application"
      aria-roledescription="mind map"
      aria-label="Mind map canvas. Use arrow keys to move between topics."
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onDragOver={onDragOver}
      onDragLeave={() => setFileOver(false)}
      onDrop={onDrop}
    >
      <svg
        ref={svgRef}
        className="block h-full w-full touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onDoubleClick={onDoubleClick}
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
        onPointerLeave={() => reportPresence({ cursor: null })}
        role="tree"
        aria-multiselectable
        aria-label={sheet.topics[sheet.rootTopicId]?.title}
      >
        <MapScene
          sheet={sheet}
          result={result}
          look={look}
          viewport={viewport}
          visible={visible}
          dimmed={dimmed}
          selected={selected}
          highlights={highlights}
          editingId={editingId}
          item={item}
        >
          {linking?.point && result.boxes.get(linking.from) && (
            <LinkPreview
              from={result.boxes.get(linking.from) as Box}
              to={linking.point}
              color={look.theme.ui.relationship}
            />
          )}
          {dropBox && drag?.target && (
            <DropIndicator
              box={dropBox}
              kind={drag.target.kind}
              axis={drag.target.kind === "child" ? "y" : drag.target.axis}
              color={theme.dropTarget}
            />
          )}
          {drag && (
            <DragGhost
              drag={drag}
              title={sheet.topics[drag.ids[0] as string]?.title ?? ""}
              color={theme.selection}
            />
          )}
          <LiveCursors boxes={result.boxes} k={viewport.k} />
          {marquee && (
            <rect
              {...marquee}
              fill={theme.selection}
              fillOpacity={0.08}
              stroke={theme.selection}
              strokeDasharray="4 3"
              strokeWidth={1 / viewport.k}
            />
          )}
          {editingId && editingBox && editingMeasure && (
            <TopicEditor
              key={editingId}
              id={editingId}
              title={sheet.topics[editingId]?.title ?? ""}
              seed={editingSeed}
              box={editingBox}
              measure={editingMeasure}
              onDone={focusCanvas}
            />
          )}
        </MapScene>
      </svg>
      {noteHover && sheet.topics[noteHover.topicId]?.notes && (
        <NotePreview hover={noteHover} notes={sheet.topics[noteHover.topicId]?.notes ?? null} />
      )}
      <CanvasChips />
      {!zen && <Minimap background={look.background} topicColor={look.theme.line.color} />}
      {fileOver && (
        <div className="pointer-events-none absolute inset-2 flex items-end justify-center rounded-xl border-2 border-dashed border-brand-500 bg-brand-500/5 pb-16 text-sm font-medium text-brand-700 dark:text-brand-300">
          Drop on a topic to add images or attachments
        </div>
      )}
      <div className="sr-only" aria-live="polite">
        {focused
          ? `Selected: ${focused.title || "empty topic"}`
          : selection.length > 1
            ? `${selection.length} topics selected`
            : ""}
      </div>
    </div>
  );
}

function DropIndicator({
  box,
  kind,
  axis,
  color,
}: {
  box: Box;
  kind: DropTarget["kind"];
  axis: "x" | "y";
  color: string;
}) {
  if (kind === "child") {
    return (
      <rect
        x={box.x - 6}
        y={box.y - 6}
        width={box.width + 12}
        height={box.height + 12}
        rx={10}
        fill={color}
        fillOpacity={0.1}
        stroke={color}
        strokeWidth={2}
        strokeDasharray="6 4"
        pointerEvents="none"
      />
    );
  }
  if (axis === "x") {
    const x = kind === "before" ? box.x - 7 : box.x + box.width + 7;
    return (
      <g pointerEvents="none" stroke={color} strokeWidth={3} strokeLinecap="round">
        <path d={`M${x},${box.y} V${box.y + box.height}`} />
        <circle cx={x} cy={box.y} r={3} fill={color} />
      </g>
    );
  }
  const y = kind === "before" ? box.y - 7 : box.y + box.height + 7;
  return (
    <g pointerEvents="none" stroke={color} strokeWidth={3} strokeLinecap="round">
      <path d={`M${box.x},${y} H${box.x + box.width}`} />
      <circle cx={box.x} cy={y} r={3} fill={color} />
    </g>
  );
}

function DragGhost({ drag, title, color }: { drag: DragView; title: string; color: string }) {
  const label = drag.ids.length > 1 ? `${title} +${drag.ids.length - 1}` : title;
  const width = Math.min(220, 24 + label.length * 7);
  return (
    <g
      transform={`translate(${drag.point.x + 12},${drag.point.y + 12})`}
      pointerEvents="none"
      opacity={0.9}
    >
      <rect width={width} height={28} rx={6} fill={color} />
      <text x={12} y={18} fontSize={13} fill="#fff" fontWeight={500}>
        {label.length > 28 ? `${label.slice(0, 27)}…` : label}
      </text>
      {!drag.target && (
        <text x={2} y={44} fontSize={11} fill={color}>
          {drag.floating ? "Move here" : "Drop to make a floating topic"}
        </text>
      )}
    </g>
  );
}
