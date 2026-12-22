/** Quick capture: type ideas and drop them into a map (the Inbox map by default). */
import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, json } from "@/api/client";
import { mapsKey, useMaps } from "@/api/maps";
import { toast } from "@/components/toastStore";
import { usePaletteStore } from "./paletteStore";

interface CaptureResult {
  map_id: string;
  map_title: string;
  added: number;
}

export function QuickCapture() {
  const open = usePaletteStore((s) => s.captureOpen);
  const initial = usePaletteStore((s) => s.captureText);
  const close = usePaletteStore((s) => s.closeCapture);
  const qc = useQueryClient();
  const maps = useMaps({ view: "active", sort: "updated_desc", q: "" });
  const [text, setText] = useState("");
  const [mapId, setMapId] = useState("");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<CaptureResult | null>(null);

  useEffect(() => {
    if (open) {
      setText(initial);
      setLast(null);
    }
  }, [open, initial]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const result = await api<CaptureResult>("/capture", {
        method: "POST",
        body: json({ text, ...(mapId ? { map_id: mapId } : {}) }),
      });
      setLast(result);
      setText("");
      void qc.invalidateQueries({ queryKey: mapsKey });
      toast(
        `Added ${result.added} ${result.added === 1 ? "idea" : "ideas"} to “${result.map_title}”`,
        "success",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't capture that", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40" />
        <Dialog.Content className="card fixed left-1/2 top-[15%] z-50 w-[min(34rem,92vw)] -translate-x-1/2 p-5 shadow-xl">
          <Dialog.Title className="text-lg font-semibold">Quick capture</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            One idea per line. They're added under the central topic of the map you pick.
          </Dialog.Description>
          <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
            <textarea
              className="input min-h-28"
              aria-label="Ideas"
              autoFocus
              value={text}
              placeholder="Call the venue&#10;Book the trains"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
              }}
            />
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Add to</span>
              <select className="input" value={mapId} onChange={(e) => setMapId(e.target.value)}>
                <option value="">Inbox (created if you don't have one)</option>
                {(maps.data ?? [])
                  .filter((m) => m.title !== "Inbox")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
              </select>
            </label>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-slate-500">
                {last && (
                  <Link className="underline" to={`/maps/${last.map_id}`} onClick={close}>
                    Open “{last.map_title}”
                  </Link>
                )}
              </span>
              <div className="flex gap-2">
                <Dialog.Close className="btn-ghost">Close</Dialog.Close>
                <button type="submit" className="btn-primary" disabled={busy || !text.trim()}>
                  {busy ? "Adding…" : "Add ideas"}
                </button>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
