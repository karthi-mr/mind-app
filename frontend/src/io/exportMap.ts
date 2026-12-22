/** Every export format, run from the export dialog. */
import { exportText, type TextFormat } from "@/api/io";
import type { ThemeMode } from "@/themes/themes";
import type { SheetContent } from "@/types/sheet";
import { sheetToCsv } from "./csv";
import { safeFileName, saveBlob } from "./download";
import { buildPdf, type PdfLayout } from "./pdf";
import { blobToDataUrl, fitScale, svgToPng } from "./raster";
import { renderSheetSvg, type RenderedSvg } from "./renderSvg";

export type ExportFormat = "png" | "svg" | "pdf" | "csv" | "print" | TextFormat;

export interface ExportRequest {
  format: ExportFormat;
  mapId: string;
  mapTitle: string;
  sheetTitle: string;
  sheet: SheetContent;
  mode: ThemeMode;
  scale?: number;
  transparent?: boolean;
  pdfLayout?: PdfLayout;
}

/** Notes for the user about what the file left out, if anything. */
export type ExportNotes = string[];

const TEXT_EXT: Record<TextFormat, string> = {
  markdown: "md",
  opml: "opml",
  text: "txt",
  json: "json",
  pptx: "pptx",
  mermaid: "mermaid.md",
  docx: "docx",
};

function fileTitle(req: ExportRequest): string {
  return req.sheetTitle && req.sheetTitle !== "Sheet 1"
    ? `${req.mapTitle} - ${req.sheetTitle}`
    : req.mapTitle;
}

function imageNotes(rendered: RenderedSvg): ExportNotes {
  return rendered.missingImages
    ? [`${rendered.missingImages} images couldn't be loaded and were left out.`]
    : [];
}

/** A PNG, falling back to one without equations if the browser won't draw them. */
async function png(
  req: ExportRequest,
  scale: number,
  mode: ThemeMode,
  transparent: boolean,
): Promise<{ blob: Blob; rendered: RenderedSvg; notes: ExportNotes }> {
  const rendered = await renderSheetSvg(req.sheet, { mode, transparent });
  const k = fitScale(rendered.width, rendered.height, scale);
  const notes = imageNotes(rendered);
  if (k < scale)
    notes.push(`The map is too large for ${scale}×, so it was saved at ${k.toFixed(2)}×.`);
  try {
    return {
      blob: await svgToPng(rendered.svg, rendered.width, rendered.height, k),
      rendered,
      notes,
    };
  } catch (e) {
    if (!rendered.hasEquations) throw e;
    const plain = await renderSheetSvg(req.sheet, { mode, transparent, withoutEquations: true });
    notes.push("This browser can't draw equations into pictures, so they were left out.");
    return {
      blob: await svgToPng(plain.svg, plain.width, plain.height, k),
      rendered: plain,
      notes,
    };
  }
}

export async function runExport(req: ExportRequest): Promise<ExportNotes> {
  const title = fileTitle(req);
  switch (req.format) {
    case "svg": {
      const rendered = await renderSheetSvg(req.sheet, { mode: req.mode });
      saveBlob(new Blob([rendered.svg], { type: "image/svg+xml" }), safeFileName(title, "svg"));
      return imageNotes(rendered);
    }
    case "png": {
      const out = await png(req, req.scale ?? 2, req.mode, req.transparent ?? false);
      saveBlob(out.blob, safeFileName(title, "png"));
      return out.notes;
    }
    case "pdf": {
      // Printed pages read best light, whatever the screen shows.
      const drawn = await renderSheetSvg(req.sheet, { mode: "light" });
      try {
        const { buildVectorPdf } = await import("./vectorPdf");
        const { doc, pictureTexts, lostEquations } = await buildVectorPdf(
          drawn.svg,
          drawn.width,
          drawn.height,
          req.pdfLayout ?? "fit",
          title,
        );
        saveBlob(doc.output("blob"), safeFileName(title, "pdf"));
        const notes = imageNotes(drawn);
        if (lostEquations)
          notes.push("This browser can't draw equations into a PDF, so they were left out.");
        if (pictureTexts)
          notes.push(
            "Text in scripts or symbols that PDF fonts don't have was drawn as pictures, so it can't be searched.",
          );
        return notes;
      } catch (e) {
        // A drawing the PDF library can't manage still gets exported, as a picture.
        console.warn("Falling back to a picture PDF", e);
      }
      const out = await png(req, 2, "light", false);
      const doc = buildPdf(
        await blobToDataUrl(out.blob),
        out.rendered.width,
        out.rendered.height,
        req.pdfLayout ?? "fit",
        title,
      );
      saveBlob(doc.output("blob"), safeFileName(title, "pdf"));
      return out.notes;
    }
    case "csv":
      saveBlob(new Blob([sheetToCsv(req.sheet)], { type: "text/csv" }), safeFileName(title, "csv"));
      return [];
    case "print": {
      const rendered = await renderSheetSvg(req.sheet, { mode: "light" });
      printSvg(rendered.svg, title);
      return imageNotes(rendered);
    }
    default: {
      const blob = await exportText(req.mapId, req.format);
      saveBlob(blob, safeFileName(req.mapTitle, TEXT_EXT[req.format]));
      return [];
    }
  }
}

/** Print through a hidden frame holding just the map, scaled to the page. */
export function printSvg(svg: string, title: string): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  const escaped = title.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);
  doc.open();
  doc.write(
    `<!doctype html><html><head><title>${escaped}</title><style>` +
      "@page{margin:12mm}html,body{margin:0;height:100%}" +
      "body{display:flex;align-items:center;justify-content:center}" +
      "svg{max-width:100%;max-height:100vh;width:auto;height:auto}" +
      `</style></head><body>${svg.replace(/^<\?xml[^>]*>\s*/, "")}</body></html>`,
  );
  doc.close();
  const cleanup = () => setTimeout(() => frame.remove(), 1000);
  win.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(() => {
    win.focus();
    win.print();
  }, 50);
  setTimeout(() => frame.remove(), 60_000);
}
