/**
 * Draw a sheet as a standalone SVG document for export: the same MapScene the editor uses,
 * rendered off-screen and serialised, with uploaded images inlined so the file stands alone.
 */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { buildMapLook } from "@/canvas/mapLook";
import { MapScene } from "@/canvas/MapScene";
import { getMeasure } from "@/canvas/sharedMeasure";
import { layout } from "@/layout";
import { equationCss } from "./equationCss";
import type { ThemeMode } from "@/themes/themes";
import type { SheetContent } from "@/types/sheet";

const ORIGIN = { x: 0, y: 0, k: 1 };
export const EXPORT_PADDING = 32;

export interface RenderOptions {
  mode: ThemeMode;
  /** Leave the theme's background colour out (PNG with a transparent background). */
  transparent?: boolean;
  /** Leave equations out (for browsers that can't draw them into a picture). */
  withoutEquations?: boolean;
}

export interface RenderedSvg {
  svg: string;
  width: number;
  height: number;
  hasEquations: boolean;
  /** Images that couldn't be fetched and were left out. */
  missingImages: number;
}

const EXPORT_CSS =
  ".mf-equation{line-height:1.2;white-space:nowrap}.mf-equation .katex-display{margin:0}";

async function toDataUrl(href: string): Promise<string | null> {
  try {
    const res = await fetch(href, { credentials: "include" });
    if (!res.ok) return null;
    const type = (res.headers.get("Content-Type") ?? "").split(";")[0]?.trim();
    if (!type?.startsWith("image/")) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:${type};base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

export async function renderSheetSvg(
  sheet: SheetContent,
  options: RenderOptions,
): Promise<RenderedSvg> {
  const built = buildMapLook(sheet, options.mode, getMeasure());
  const look = { ...built, pattern: "none" as const };
  const result = layout(sheet, look.measure, look.options);
  const pad = EXPORT_PADDING;
  const { x, y } = result.bounds;
  const width = Math.ceil(result.bounds.width + pad * 2);
  const height = Math.ceil(result.bounds.height + pad * 2);

  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() =>
    root.render(
      <svg width={width} height={height} viewBox={`${x - pad} ${y - pad} ${width} ${height}`}>
        <style>{EXPORT_CSS}</style>
        {!options.transparent && (
          <rect x={x - pad} y={y - pad} width={width} height={height} fill={look.background} />
        )}
        <MapScene sheet={sheet} result={result} look={look} viewport={ORIGIN} readOnly />
      </svg>,
    ),
  );
  const svgEl = host.querySelector("svg");
  if (!svgEl) {
    root.unmount();
    throw new Error("The map could not be drawn");
  }

  // Interaction-only bits (hit areas, hover controls) don't belong in a picture.
  svgEl.querySelectorAll(".mf-toggle, [data-image-resize]").forEach((el) => el.remove());
  const equations = svgEl.querySelectorAll("foreignObject");
  const hasEquations = equations.length > 0;
  if (options.withoutEquations) equations.forEach((el) => el.remove());
  else if (hasEquations) svgEl.querySelector("style")?.append(await equationCss());

  let missingImages = 0;
  for (const image of Array.from(svgEl.querySelectorAll("image"))) {
    const href = image.getAttribute("href") ?? "";
    if (href.startsWith("data:")) continue;
    const data = await toDataUrl(href);
    if (data) image.setAttribute("href", data);
    else {
      image.remove();
      missingImages += 1;
    }
  }

  const svg = new XMLSerializer().serializeToString(svgEl);
  root.unmount();
  return {
    svg: `<?xml version="1.0" encoding="UTF-8"?>\n${svg}`,
    width,
    height,
    hasEquations,
    missingImages,
  };
}
