/**
 * A static, read-only drawing of a sheet scaled to fit its box: template previews, map
 * thumbnails and the version-history preview.
 */
import { useMemo } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { layout } from "@/layout";
import { useUiStore } from "@/store/uiStore";
import type { SheetContent } from "@/types/sheet";
import { MapScene } from "./MapScene";
import { buildMapLook } from "./mapLook";
import { getMeasure } from "./sharedMeasure";

const ORIGIN = { x: 0, y: 0, k: 1 };

export interface SheetPreviewProps {
  sheet: SheetContent;
  /** Draw the theme's background pattern (off for small thumbnails). */
  pattern?: boolean;
  className?: string;
  label?: string;
}

/** A preview that fails to draw shows an empty box rather than breaking the page. */
export function SheetPreview(props: SheetPreviewProps) {
  return (
    <ErrorBoundary
      fallback={
        <div className={props.className} role="img" aria-label={props.label ?? "Map preview"} />
      }
    >
      <Preview {...props} />
    </ErrorBoundary>
  );
}

function Preview({ sheet, pattern = false, className, label }: SheetPreviewProps) {
  const colorMode = useUiStore((s) => s.colorMode);
  const look = useMemo(() => {
    const built = buildMapLook(sheet, colorMode, getMeasure());
    return pattern ? built : { ...built, pattern: "none" as const };
  }, [sheet, colorMode, pattern]);
  const result = useMemo(() => layout(sheet, look.measure, look.options), [sheet, look]);
  const pad = 24;
  const { x, y, width, height } = result.bounds;
  return (
    <svg
      className={className}
      viewBox={`${x - pad} ${y - pad} ${width + pad * 2} ${height + pad * 2}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ background: look.background }}
      role="img"
      aria-label={label ?? "Map preview"}
      data-testid="sheet-preview"
    >
      <MapScene sheet={sheet} result={result} look={look} viewport={ORIGIN} readOnly />
    </svg>
  );
}
