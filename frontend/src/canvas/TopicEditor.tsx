import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useMapChoices } from "@/api/links";
import { linkQueryAt } from "./linkQuery";
import { addChildTopic, commitTitle } from "@/features/editor/commands";
import { matchScore } from "@/features/palette/paletteStore";
import { setHyperlink } from "@/store/contentOps";
import * as ops from "@/store/topicOps";
import type { Box, TopicMeasure } from "@/layout/types";
import { FONT_FAMILY } from "@/layout/measure";
import { useDocStore } from "@/store/documentStore";

interface Props {
  id: string;
  title: string;
  seed: string | null;
  box: Box;
  measure: TopicMeasure;
  /** Called when editing ends, so the canvas can take focus back. */
  onDone: () => void;
}

/** In-place text editor, drawn over the topic inside the SVG. Typing [[ links to another map. */
export function TopicEditor({ id, title, seed, box, measure: m, onDone }: Props) {
  const [value, setValue] = useState(seed ?? title);
  const [caret, setCaret] = useState((seed ?? title).length);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const finished = useRef(false);
  const linkTo = useRef<string | null>(null);
  const { mapId } = useParams();

  const query = linkQueryAt(value, caret);
  const open = query !== null && dismissed !== value;
  const maps = useMapChoices(query !== null);
  const choices = useMemo(() => {
    if (query === null) return [];
    return (maps.data ?? [])
      .filter((m) => m.id !== mapId)
      .map((m) => ({ m, s: matchScore(query, m.title) }))
      .filter(({ s }) => s >= 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 6)
      .map(({ m }) => m);
  }, [maps.data, query, mapId]);
  const current = choices[Math.min(active, choices.length - 1)];

  const pick = (choice: { id: string; title: string }) => {
    const before = value.slice(0, caret).replace(/\[\[[^[\]\n]*$/, "");
    const next = before + choice.title + value.slice(caret);
    linkTo.current = choice.id;
    setValue(next);
    const at = before.length + choice.title.length;
    setCaret(at);
    requestAnimationFrame(() => ref.current?.setSelectionRange(at, at));
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (seed === null) el.select();
    else el.setSelectionRange(el.value.length, el.value.length);
  }, [seed]);

  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const target = linkTo.current;
    if (save && target) {
      useDocStore.getState().commit("Link to map", (d) => {
        ops.setTitle(d, id, value);
        setHyperlink(d, id, { kind: "map", target });
      });
    } else if (save) commitTitle(id, value);
    useDocStore.getState().stopEditing();
    onDone();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation(); // canvas shortcuts must not fire while typing
    if (open && choices.length > 0) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive((i) => (i + step + choices.length) % choices.length);
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && current) {
        e.preventDefault();
        pick(current);
        return;
      }
    }
    if (open && e.key === "Escape") {
      e.preventDefault();
      setDismissed(value);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    } else if (e.key === "Tab") {
      e.preventDefault();
      finish(true);
      if (!e.shiftKey) addChildTopic();
    }
  };

  // Cover the text block only, so images, labels and markers stay visible while typing.
  const tb = m.content.text;
  const padX = 8;
  const padY = 4;
  const lines = value.split("\n").length;
  const width = Math.max(tb.width + padX * 2, 120);
  const height = Math.max(tb.height, m.lineHeight * lines) + padY * 2;
  return (
    <foreignObject
      x={box.x + tb.x + tb.width / 2 - width / 2}
      y={box.y + tb.y - padY}
      width={width + 200}
      height={height + (open ? 320 : 200)}
    >
      <textarea
        ref={ref}
        aria-label="Topic text"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setCaret(e.target.selectionStart);
          setActive(0);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        role={open ? "combobox" : undefined}
        aria-expanded={open ? true : undefined}
        aria-controls={open ? "mf-link-choices" : undefined}
        aria-activedescendant={open && current ? `mf-link-${current.id}` : undefined}
        onKeyDown={onKeyDown}
        onBlur={() => finish(true)}
        onPointerDown={(e) => e.stopPropagation()}
        rows={1}
        style={{
          minWidth: width,
          minHeight: height,
          fieldSizing: "content",
          maxWidth: width + 200,
          padding: `${padY - 2}px ${padX - 2}px`,
          font: `${m.fontWeight} ${m.fontSize}px/${m.lineHeight}px ${FONT_FAMILY}`,
          color: "var(--mf-editor-fg)",
          background: "var(--mf-editor-bg)",
          border: "2px solid var(--mf-editor-ring)",
          borderRadius: 8,
          outline: "none",
          resize: "none",
          textAlign: "center",
          overflow: "hidden",
          boxSizing: "border-box",
          display: "block",
        }}
      />
      {open && (
        <ul
          id="mf-link-choices"
          role="listbox"
          aria-label="Link to a map"
          className="mt-1 w-64 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-left text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          <li className="px-3 pb-1 text-[11px] uppercase tracking-wide text-slate-400">
            Link to a map
          </li>
          {choices.length === 0 && (
            <li className="px-3 py-1.5 text-slate-500">
              {maps.isLoading ? "Loading…" : "No map matches"}
            </li>
          )}
          {choices.map((m, i) => (
            <li
              key={m.id}
              id={`mf-link-${m.id}`}
              role="option"
              aria-selected={m === current}
              className={`cursor-pointer truncate px-3 py-1.5 ${m === current ? "bg-slate-100 dark:bg-slate-800" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => setActive(i)}
              onClick={() => pick(m)}
            >
              {m.title}
            </li>
          ))}
        </ul>
      )}
    </foreignObject>
  );
}
