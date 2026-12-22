/** PDF page layout, and the fallback PDF: the map as a picture, on one page (fitted) or tiled across A4 pages at full size. */
import { jsPDF } from "jspdf";

export type PdfLayout = "fit" | "pages";

export const MARGIN = 28; // points
export const PX_TO_PT = 0.75;

export interface PdfPage {
  x: number;
  y: number;
}

/** Offsets of each page's window onto a picture `w`×`h` points, for page area `pw`×`ph`. */
export function tilePages(w: number, h: number, pw: number, ph: number): PdfPage[] {
  const pages: PdfPage[] = [];
  for (let y = 0; y < h - 0.5; y += ph) {
    for (let x = 0; x < w - 0.5; x += pw) pages.push({ x, y });
  }
  return pages.length ? pages : [{ x: 0, y: 0 }];
}

export function buildPdf(
  png: string,
  width: number,
  height: number,
  mode: PdfLayout,
  title: string,
): jsPDF {
  const landscape = width >= height;
  const doc = new jsPDF({
    orientation: landscape ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });
  doc.setProperties({ title, creator: "MindForge" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const areaW = pageW - MARGIN * 2;
  const areaH = pageH - MARGIN * 2;

  if (mode === "fit") {
    const k = Math.min(areaW / width, areaH / height);
    const w = width * k;
    const h = height * k;
    doc.addImage(png, "PNG", (pageW - w) / 2, (pageH - h) / 2, w, h, "map", "FAST");
    return doc;
  }

  const w = width * PX_TO_PT;
  const h = height * PX_TO_PT;
  tilePages(w, h, areaW, areaH).forEach((page, i) => {
    if (i > 0) doc.addPage();
    // Draw the whole picture shifted under a clipping window: each page shows its tile.
    doc.saveGraphicsState();
    doc.rect(MARGIN, MARGIN, areaW, areaH, null);
    doc.clip();
    doc.discardPath();
    doc.addImage(png, "PNG", MARGIN - page.x, MARGIN - page.y, w, h, "map", "FAST");
    doc.restoreGraphicsState();
  });
  return doc;
}
