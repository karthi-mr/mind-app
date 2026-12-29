import * as Dialog from "@radix-ui/react-dialog";
import { Keyboard, X } from "lucide-react";
import { formatCombo } from "@/hooks/hotkeys";
import { VIEW_KEYMAP, VIEW_LABELS, type ViewCommand } from "@/features/views/viewKeymap";
import { COMMAND_LABELS, DEFAULT_KEYMAP, EXTRA_SHORTCUTS, type EditorCommand } from "./keymap";

export function ShortcutsDialog() {
  const rows: [string, string, string[]][] = [
    ...(Object.keys(DEFAULT_KEYMAP) as EditorCommand[]).map((c): [string, string, string[]] => [
      c,
      COMMAND_LABELS[c],
      DEFAULT_KEYMAP[c],
    ]),
    ...(Object.keys(VIEW_KEYMAP) as ViewCommand[]).map((c): [string, string, string[]] => [
      `view-${c}`,
      VIEW_LABELS[c],
      VIEW_KEYMAP[c],
    ]),
  ];
  return (
    <Dialog.Root>
      <Dialog.Trigger
        className="btn-ghost px-2"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts"
      >
        <Keyboard className="h-4 w-4" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className="card fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(94vw,34rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6">
          <div className="mb-4 flex items-center">
            <Dialog.Title className="flex-1 text-lg font-semibold">Keyboard shortcuts</Dialog.Title>
            <Dialog.Close className="btn-ghost px-2" aria-label="Close">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            Shortcuts available in the map editor
          </Dialog.Description>
          <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm">
            {rows.map(([key, label, combos]) => (
              <div key={key} className="contents">
                <dt>{label}</dt>
                <dd className="text-right">
                  {combos.map((combo) => (
                    <kbd
                      key={combo}
                      className="ml-1 rounded-sm border border-slate-300 px-1.5 py-0.5 font-mono text-xs dark:border-slate-600"
                    >
                      {formatCombo(combo)}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
            {EXTRA_SHORTCUTS.map(([keys, label]) => (
              <div key={label} className="contents">
                <dt>{label}</dt>
                <dd className="text-right font-mono text-xs text-slate-500">
                  {keys.replace(/Mod/g, formatCombo("Mod+X").replace(/\+?X$/, ""))}
                </dd>
              </div>
            ))}
          </dl>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
