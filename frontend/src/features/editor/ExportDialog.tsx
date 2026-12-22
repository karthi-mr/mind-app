/** Export the open sheet as a picture, PDF, CSV or print, or the whole map as text, Word,
slides, Mermaid or JSON. */
import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { toast } from "@/components/toastStore";
import type { PdfLayout } from "@/io/pdf";
import { type ExportFormat, runExport } from "@/io/exportMap";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";

interface FormatDef {
  id: ExportFormat;
  label: string;
  hint: string;
}

const SHEET_FORMATS: FormatDef[] = [
  { id: "png", label: "PNG image", hint: "A picture of this sheet" },
  { id: "svg", label: "SVG image", hint: "Sharp at any size; opens in browsers and design apps" },
  { id: "pdf", label: "PDF", hint: "Sharp at any zoom, with searchable text" },
  { id: "csv", label: "CSV table", hint: "One row per topic, for spreadsheets" },
  { id: "print", label: "Print", hint: "Print this sheet, fitted to the page" },
];

const MAP_FORMATS: FormatDef[] = [
  { id: "markdown", label: "Markdown", hint: "Headings and nested lists, with notes" },
  { id: "opml", label: "OPML", hint: "An outline other apps can open" },
  { id: "text", label: "Plain text", hint: "An indented outline" },
  { id: "docx", label: "Word", hint: "A document with headings, notes, pictures and tables" },
  { id: "pptx", label: "PowerPoint", hint: "A slide per main branch, subtopics as bullets" },
  { id: "mermaid", label: "Mermaid", hint: "Mind map diagrams for docs, GitHub and Notion" },
  { id: "json", label: "MindForge JSON", hint: "Everything, to import back later" },
];

interface Props {
  mapId: string;
  mapTitle: string;
  sheetTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  saveNow: () => Promise<boolean>;
}

const content =
  "card fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(94vw,32rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6";

export function ExportDialog({ mapId, mapTitle, sheetTitle, open, onOpenChange, saveNow }: Props) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [scale, setScale] = useState(2);
  const [transparent, setTransparent] = useState(false);
  const [pdfLayout, setPdfLayout] = useState<PdfLayout>("fit");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    const sheet = useDocStore.getState().sheet;
    if (!sheet) return;
    setBusy(true);
    try {
      // Text formats are made on the server from the saved map: save first.
      if (MAP_FORMATS.some((f) => f.id === format) && !(await saveNow())) {
        toast("Couldn't save the latest changes, so nothing was exported. Try again.", "error");
        return;
      }
      const notes = await runExport({
        format,
        mapId,
        mapTitle,
        sheetTitle,
        sheet,
        mode: useUiStore.getState().colorMode,
        scale,
        transparent,
        pdfLayout,
      });
      onOpenChange(false);
      if (notes.length) toast(notes.join(" "), "info");
    } catch (e) {
      toast(e instanceof Error ? e.message : "The export failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const option = (f: FormatDef) => (
    <label
      key={f.id}
      className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
    >
      <input
        type="radio"
        name="export-format"
        className="mt-1"
        checked={format === f.id}
        onChange={() => setFormat(f.id)}
      />
      <span>
        <span className="block text-sm font-medium">{f.label}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{f.hint}</span>
      </span>
    </label>
  );

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className={content} aria-describedby={undefined}>
          <Dialog.Title className="text-lg font-semibold">Export</Dialog.Title>
          <fieldset className="mt-4">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              This sheet{sheetTitle ? ` (${sheetTitle})` : ""}
            </legend>
            {SHEET_FORMATS.map(option)}
          </fieldset>
          <fieldset className="mt-3">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Whole map (every sheet)
            </legend>
            {MAP_FORMATS.map(option)}
          </fieldset>

          {format === "png" && (
            <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                Scale
                <select
                  className="input w-auto py-1"
                  value={scale}
                  onChange={(e) => setScale(Number(e.target.value))}
                >
                  {[1, 2, 3, 4].map((k) => (
                    <option key={k} value={k}>
                      {k}×
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={transparent}
                  onChange={(e) => setTransparent(e.target.checked)}
                />
                Transparent background
              </label>
            </div>
          )}
          {format === "pdf" && (
            <div className="mt-4 flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="pdf-layout"
                  checked={pdfLayout === "fit"}
                  onChange={() => setPdfLayout("fit")}
                />
                Fit on one page
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="pdf-layout"
                  checked={pdfLayout === "pages"}
                  onChange={() => setPdfLayout("pages")}
                />
                Full size, several pages
              </label>
            </div>
          )}

          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close className="btn-ghost">Cancel</Dialog.Close>
            <button className="btn-primary" disabled={busy} onClick={() => void run()}>
              {busy ? "Exporting…" : format === "print" ? "Print" : "Export"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
