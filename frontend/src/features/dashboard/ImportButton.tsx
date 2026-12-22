/** Import a .xmind, FreeMind/Freeplane (.mm), Markdown, OPML, text or MindForge JSON file as a new map. */
import { useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "@/api/client";
import { IMPORT_ACCEPT, importMap, type ImportResult } from "@/api/io";
import { mapsKey } from "@/api/maps";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";

interface Props {
  folderId: string | null;
  teamId?: string | null;
  className?: string;
  compact?: boolean;
}

export function ImportButton({ folderId, teamId = null, className, compact = false }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const imported = await importMap(file, folderId, teamId);
      await qc.invalidateQueries({ queryKey: mapsKey });
      if (imported.skipped.length) setResult(imported);
      else {
        toast(`Imported “${imported.map.title}”`, "success");
        navigate(`/maps/${imported.map.id}`);
      }
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "The import failed. Try again.", "error");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <>
      <button
        type="button"
        className={className ?? "btn-ghost w-full justify-center"}
        disabled={busy}
        onClick={() => input.current?.click()}
        aria-label={compact ? "Import a file" : undefined}
        title="Import .xmind, FreeMind (.mm), Markdown, OPML, text or JSON"
      >
        <Upload className="h-4 w-4" /> {!compact && (busy ? "Importing…" : "Import")}
      </button>
      <input
        ref={input}
        type="file"
        accept={IMPORT_ACCEPT}
        className="hidden"
        data-testid="import-input"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <ConfirmDialog
        open={result !== null}
        onOpenChange={(open) => !open && setResult(null)}
        title={`Imported “${result?.map.title ?? ""}”`}
        description={
          <>
            <span className="block">These couldn&apos;t be brought over:</span>
            <ul className="mt-2 list-disc space-y-0.5 pl-5">
              {result?.skipped.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </>
        }
        confirmLabel="Open map"
        onConfirm={() => {
          if (result) navigate(`/maps/${result.map.id}`);
        }}
      />
    </>
  );
}
