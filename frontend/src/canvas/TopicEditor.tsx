import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { addChildTopic, commitTitle } from "@/features/editor/commands";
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

/** In-place text editor, drawn over the topic inside the SVG. */
export function TopicEditor({ id, title, seed, box, measure: m, onDone }: Props) {
  const [value, setValue] = useState(seed ?? title);
  const ref = useRef<HTMLTextAreaElement>(null);
  const finished = useRef(false);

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
    if (save) commitTitle(id, value);
    useDocStore.getState().stopEditing();
    onDone();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation(); // canvas shortcuts must not fire while typing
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
      height={height + 200}
    >
      <textarea
        ref={ref}
        aria-label="Topic text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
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
    </foreignObject>
  );
}
