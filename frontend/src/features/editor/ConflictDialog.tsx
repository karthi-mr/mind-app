import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";

interface Props {
  open: boolean;
  onReload: () => Promise<void>;
  onKeepMine: () => Promise<void>;
}

/** Shown when a save is rejected because the map changed elsewhere (HTTP 409). */
export function ConflictDialog({ open, onReload, onKeepMine }: Props) {
  const [busy, setBusy] = useState(false);
  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog.Root open={open}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content
          className="card fixed left-1/2 top-1/2 z-50 w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 p-6"
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <Dialog.Title className="text-lg font-semibold">
            This map was changed elsewhere
          </Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Another tab or device saved a newer version. Reload it, or keep your version and
            overwrite theirs.
          </Dialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <button className="btn-ghost" disabled={busy} onClick={run(onKeepMine)}>
              Keep mine
            </button>
            <button className="btn-primary" disabled={busy} onClick={run(onReload)}>
              Reload
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
