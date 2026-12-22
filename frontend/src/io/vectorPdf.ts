/**
 * PDF with real shapes and text, so it stays sharp at any zoom and its text can be searched.
 *
 * PDF's built-in fonts cover Western European text only. A piece of text with anything else in
 * it (Tamil, Hindi, Chinese, ₹, emoji) is drawn as a small picture made with the screen's own
 * fonts, and so are equations; everything around them stays sharp.
 */
import { jsPDF } from "jspdf";
import "svg2pdf.js";
import { MARGIN, PX_TO_PT, type PdfLayout, tilePages } from "./pdf";
import { blobToDataUrl, svgToPng } from "./raster";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Pixels per map unit for the parts that have to be pictures. */
const PICTURE_SCALE = 4;

/** Characters of Windows-1252 outside Latin-1, which PDF's built-in fonts also have. */
const EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

export function fitsPdfFont(text: string): boolean {
  return [...text].every((c) => {
    const code = c.codePointAt(0) as number;
    return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || EXTRA.has(c);
  });
}

/** The built-in PDF font closest to a CSS font family. */
export function pdfFont(family: string): "helvetica" | "times" | "courier" {
  const f = family.toLowerCase();
  if (/mono|courier|menlo|consol/.test(f)) return "courier";
  if (/georgia|times|garamond|palatino|cambria/.test(f) || /(^|[^-])\bserif/.test(f))
    return "times";
  return "helvetica";
}

function pictureOf(
  href: string,
  box: { x: number; y: number; width: number; height: number },
): SVGImageElement {
  const image = document.createElementNS(SVG_NS, "image");
  image.setAttribute("href", href);
  for (const key of ["x", "y", "width", "height"] as const)
    image.setAttribute(key, String(box[key]));
  return image;
}

/** Draw one element on its own as a PNG data URL. */
async function rasterise(
  el: Element,
  box: { x: number; y: number; width: number; height: number },
  css: string,
): Promise<string> {
  const svg =
    `<svg xmlns="${SVG_NS}" width="${box.width}" height="${box.height}" ` +
    `viewBox="${box.x} ${box.y} ${box.width} ${box.height}"><style>${css}</style>` +
    `${new XMLSerializer().serializeToString(el)}</svg>`;
  return blobToDataUrl(await svgToPng(svg, box.width, box.height, PICTURE_SCALE));
}

/** Use a built-in font, a little smaller if it would come out wider than on screen. */
function setBuiltInFont(text: SVGTextElement, doc: jsPDF): void {
  const font = pdfFont(text.getAttribute("font-family") ?? "");
  const bold = Number(text.getAttribute("font-weight") ?? 400) >= 600;
  const italic = text.getAttribute("font-style") === "italic";
  const size = Number(text.getAttribute("font-size") ?? 14);
  doc.setFont(font, `${bold ? "bold" : ""}${italic ? "italic" : ""}` || "normal");
  let ratio = 1;
  const parts = text.querySelectorAll("tspan");
  for (const part of parts.length ? Array.from(parts) : [text]) {
    const onScreen = (part as SVGTextContentElement).getComputedTextLength?.() ?? 0;
    const inPdf = doc.getStringUnitWidth(part.textContent ?? "") * size;
    if (onScreen > 0 && inPdf > onScreen) ratio = Math.min(ratio, onScreen / inPdf);
  }
  text.setAttribute("font-family", font);
  text.setAttribute("font-weight", bold ? "bold" : "normal");
  text.setAttribute("font-size", String(size * Math.max(ratio, 0.75)));
}

/** Swap whatever a PDF can't draw itself for pictures. */
async function prepare(
  svg: SVGSVGElement,
  doc: jsPDF,
): Promise<Pick<VectorPdf, "pictureTexts" | "lostEquations">> {
  const css = svg.querySelector("style")?.textContent ?? "";
  svg.querySelectorAll("style, defs, title").forEach((el) => el.remove());
  let pictureTexts = 0;
  let lostEquations = 0;
  for (const text of Array.from(svg.querySelectorAll("text"))) {
    if (!text.textContent?.trim()) {
      text.remove();
    } else if (fitsPdfFont(text.textContent)) {
      setBuiltInFont(text, doc);
    } else {
      const b = text.getBBox();
      // Room for accents and slants that reach outside the measured box.
      const box = { x: b.x - 2, y: b.y - 2, width: b.width + 4, height: b.height + 4 };
      text.replaceWith(pictureOf(await rasterise(text, box, ""), box));
      pictureTexts += 1;
    }
  }
  for (const eq of Array.from(svg.querySelectorAll("foreignObject"))) {
    const box = {
      x: Number(eq.getAttribute("x")),
      y: Number(eq.getAttribute("y")),
      width: Number(eq.getAttribute("width")),
      height: Number(eq.getAttribute("height")),
    };
    try {
      eq.replaceWith(pictureOf(await rasterise(eq, box, css), box));
    } catch {
      eq.remove(); // some browsers won't make a picture of an equation
      lostEquations += 1;
    }
  }
  for (const image of Array.from(svg.querySelectorAll("image"))) {
    if (/^data:image\/(png|jpeg);/.test(image.getAttribute("href") ?? "")) continue;
    const box = {
      x: Number(image.getAttribute("x")),
      y: Number(image.getAttribute("y")),
      width: Number(image.getAttribute("width")),
      height: Number(image.getAttribute("height")),
    };
    image.replaceWith(pictureOf(await rasterise(image, box, ""), box));
  }
  return { pictureTexts, lostEquations };
}

export interface VectorPdf {
  doc: jsPDF;
  /** Pieces of text that are pictures, so they can't be searched. */
  pictureTexts: number;
  /** Equations left out because the browser couldn't draw them. */
  lostEquations: number;
}

export async function buildVectorPdf(
  source: string,
  width: number,
  height: number,
  mode: PdfLayout,
  title: string,
): Promise<VectorPdf> {
  const doc = new jsPDF({
    orientation: width >= height ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
    compress: true,
  });
  doc.setProperties({ title, creator: "MindForge" });
  const areaW = doc.internal.pageSize.getWidth() - MARGIN * 2;
  const areaH = doc.internal.pageSize.getHeight() - MARGIN * 2;

  // On the page (but out of sight) so the browser can measure text.
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-99999px;top:0;visibility:hidden";
  const parsed = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
  const svg = document.importNode(parsed, true) as unknown as SVGSVGElement;
  host.appendChild(svg);
  document.body.appendChild(host);
  try {
    const swapped = await prepare(svg, doc);
    if (mode === "fit") {
      const k = Math.min(areaW / width, areaH / height);
      await doc.svg(svg, {
        x: MARGIN + (areaW - width * k) / 2,
        y: MARGIN + (areaH - height * k) / 2,
        width: width * k,
        height: height * k,
      });
      return { doc, ...swapped };
    }
    const w = width * PX_TO_PT;
    const h = height * PX_TO_PT;
    let first = true;
    for (const page of tilePages(w, h, areaW, areaH)) {
      if (!first) doc.addPage();
      first = false;
      // The whole map shifted under a clipping window: each page shows its tile.
      doc.saveGraphicsState();
      doc.rect(MARGIN, MARGIN, areaW, areaH, null);
      doc.clip();
      doc.discardPath();
      await doc.svg(svg, { x: MARGIN - page.x, y: MARGIN - page.y, width: w, height: h });
      doc.restoreGraphicsState();
    }
    return { doc, ...swapped };
  } finally {
    host.remove();
  }
}
