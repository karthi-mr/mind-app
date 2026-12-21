/** Version history: list snapshots, preview one read-only, save a version, restore one. */
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Clock, Save, X } from "lucide-react";
import { useState } from "react";
import { getVersion, restoreVersion, saveVersion, useVersions, versionsKey } from "@/api/library";
import { SheetPreview } from "@/canvas/SheetPreview";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import type { VersionSummary } from "@/types/api";

interface Props {
  mapId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  saveNow: () => Promise<boolean>;
  /** The map's sheets were replaced: reload the editor. */
  onRestored: () => void;
}

const stamp = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function versionName(v: VersionSummary): string {
  return v.label ?? (v.is_auto ? "Automatic snapshot" : "Saved version");
}

export function VersionHistory({ mapId, open, onOpenChange, saveNow, onRestored }: Props) {
  const qc = useQueryClient();
  const versions = useVersions(mapId, open);
  const [chosen, setChosen] = useState<string | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const selectedId = chosen ?? versions.data?.[0]?.id ?? null;
  const detail = useQuery({
    queryKey: ["version", selectedId],
    queryFn: () => getVersion(selectedId ?? ""),
    enabled: open && selectedId !== null,
    staleTime: Infinity,
  });
  const summary = versions.data?.find((v) => v.id === selectedId);
  const sheet = detail.data?.sheets[Math.min(sheetIndex, (detail.data?.sheets.length ?? 1) - 1)];

  const save = async () => {
    setBusy(true);
    try {
      if (!(await saveNow())) throw new Error("Your latest edits aren't saved yet; try again.");
      const created = await saveVersion(mapId, label.trim());
      setLabel("");
      setChosen(created.id);
      await qc.invalidateQueries({ queryKey: versionsKey(mapId) });
      toast("Version saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save the version", "error");
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!selectedId) return;
    try {
      if (!(await saveNow())) throw new Error("Your latest edits aren't saved yet; try again.");
      await restoreVersion(selectedId);
      await qc.invalidateQueries({ queryKey: versionsKey(mapId) });
      onRestored();
      onOpenChange(false);
      toast(summary ? `Restored “${versionName(summary)}”` : "Version restored");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't restore the version", "error");
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content
          className="card fixed inset-4 z-50 flex flex-col p-0 md:inset-10"
          aria-describedby={undefined}
        >
          <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
            <Dialog.Title className="flex-1 text-lg font-semibold">Version history</Dialog.Title>
            <Dialog.Close className="btn-ghost px-1.5" aria-label="Close">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1">
            <aside className="flex w-80 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800">
              <form
                className="flex gap-2 border-b border-slate-200 p-3 dark:border-slate-800"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save();
                }}
              >
                <input
                  className="input min-w-0 flex-1"
                  placeholder="Name (optional)"
                  aria-label="Version name"
                  maxLength={200}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <button type="submit" className="btn-primary px-3" disabled={busy}>
                  <Save className="h-4 w-4" /> Save version
                </button>
              </form>
              <p className="px-3 pt-2 text-xs text-slate-500">
                A snapshot is also kept automatically every 10 minutes while you edit.
              </p>
              <ul className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="Versions">
                {versions.data?.length === 0 && (
                  <li className="px-2 py-4 text-sm text-slate-500">No versions yet.</li>
                )}
                {versions.data?.map((v) => (
                  <li key={v.id}>
                    <button
                      className={clsx(
                        "w-full rounded-lg px-3 py-2 text-left",
                        v.id === selectedId
                          ? "bg-slate-100 dark:bg-slate-800"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/50",
                      )}
                      aria-current={v.id === selectedId ? "true" : undefined}
                      onClick={() => {
                        setChosen(v.id);
                        setSheetIndex(0);
                      }}
                    >
                      <div className="truncate text-sm font-medium">{versionName(v)}</div>
                      <div className="flex items-center gap-1 text-xs text-slate-500">
                        <Clock className="h-3 w-3" aria-hidden />
                        {stamp.format(new Date(v.created_at))}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
            <section className="flex min-w-0 flex-1 flex-col">
              {detail.data && detail.data.sheets.length > 1 && (
                <div
                  className="flex gap-1 border-b border-slate-200 px-3 py-2 dark:border-slate-800"
                  role="tablist"
                  aria-label="Sheets in this version"
                >
                  {detail.data.sheets.map((s, i) => (
                    <button
                      key={s.id}
                      role="tab"
                      aria-selected={s.id === sheet?.id}
                      className={clsx(
                        "rounded-md px-3 py-1 text-sm",
                        s.id === sheet?.id
                          ? "bg-slate-100 font-medium dark:bg-slate-800"
                          : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50",
                      )}
                      onClick={() => setSheetIndex(i)}
                    >
                      {s.title}
                    </button>
                  ))}
                </div>
              )}
              <div className="min-h-0 flex-1 p-3">
                {sheet ? (
                  <SheetPreview
                    sheet={sheet.content}
                    className="h-full w-full rounded-lg"
                    label={`Preview of ${sheet.title}`}
                  />
                ) : (
                  <p className="p-4 text-sm text-slate-500">
                    {versions.data?.length === 0
                      ? "Save a version to keep a copy you can come back to."
                      : "Loading…"}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                <span className="mr-auto text-sm text-slate-500">
                  Preview only: restoring replaces every sheet of this map.
                </span>
                <button
                  className="btn-primary"
                  disabled={!summary}
                  onClick={() => setConfirming(true)}
                >
                  Restore this version
                </button>
              </div>
            </section>
          </div>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title="Restore this version?"
            description="Every sheet goes back to how it was then. The current state is kept as a version first, so you can undo this."
            confirmLabel="Restore"
            onConfirm={restore}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
