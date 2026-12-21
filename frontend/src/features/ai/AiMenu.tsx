/** The AI menu in the editor toolbar; shown only when the server has AI turned on. */
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, ChevronRight, Sparkles, Square } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useAiEnabled } from "@/api/ai";
import { useDocStore } from "@/store/documentStore";
import { aiConvert, aiExpand, aiGenerate, aiSummarise, useAiStore } from "./aiActions";

const item =
  "flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-sm outline-none data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800";
const panel =
  "card fixed left-1/2 top-1/2 z-50 w-[min(94vw,32rem)] -translate-x-1/2 -translate-y-1/2 p-6";

export function AiMenu({ iconClassName }: { iconClassName?: string }) {
  const enabled = useAiEnabled();
  const running = useAiStore((s) => s.running);
  const selected = useDocStore((s) => (s.selection.length === 1 ? s.selection[0] : undefined));
  const hasChildren = useDocStore((s) =>
    selected ? (s.sheet?.topics[selected]?.children.length ?? 0) > 0 : false,
  );
  const [dialog, setDialog] = useState<"generate" | "convert" | null>(null);
  if (!enabled) return null;
  const busy = running !== null;

  return (
    <>
      <Menu.Root>
        <Menu.Trigger className="btn-ghost gap-0.5 px-2" aria-label="AI assist" title="AI assist">
          <Sparkles className={iconClassName} />
          <ChevronDown className="h-3 w-3 opacity-70" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={6} className="card z-50 min-w-60 p-1 shadow-lg">
            <Menu.Item className={item} disabled={busy} onSelect={() => setDialog("generate")}>
              Generate map from a prompt…
            </Menu.Item>
            <Menu.Sub>
              <Menu.SubTrigger className={item} disabled={busy || !selected}>
                <span className="flex-1">Expand topic with ideas</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent className="card z-50 min-w-32 p-1 shadow-lg" sideOffset={4}>
                  {[3, 5, 8].map((n) => (
                    <Menu.Item
                      key={n}
                      className={item}
                      onSelect={() => selected && void aiExpand(selected, n)}
                    >
                      {n} ideas
                    </Menu.Item>
                  ))}
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
            <Menu.Item
              className={item}
              disabled={busy || !selected || !hasChildren}
              onSelect={() => selected && void aiSummarise(selected)}
            >
              Summarise branch into a note
            </Menu.Item>
            <Menu.Item className={item} disabled={busy} onSelect={() => setDialog("convert")}>
              Convert text to a map…
            </Menu.Item>
            {!selected && (
              <p className="px-3 py-1.5 text-xs text-slate-500">
                Select one topic to expand or summarise it.
              </p>
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <TextDialog
        open={dialog === "generate"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Generate a map"
        description="Describe the topic. The ideas are added under the central topic as they arrive; one undo removes them all."
        label="Prompt"
        placeholder="e.g. Plan a two-week trip to Japan in spring"
        maxLength={2000}
        rows={3}
        confirm="Generate"
        onSubmit={(text) => void aiGenerate(text)}
      />
      <TextDialog
        open={dialog === "convert"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Convert text to a map"
        description="Paste notes, an article or meeting minutes. The topics are added under the selected topic (or the central topic)."
        label="Text"
        placeholder="Paste text here"
        maxLength={40000}
        rows={10}
        confirm="Convert"
        onSubmit={(text) => {
          const doc = useDocStore.getState();
          const target = doc.selection.length === 1 ? doc.selection[0] : doc.sheet?.rootTopicId;
          if (target) void aiConvert(text, target);
        }}
      />
    </>
  );
}

interface TextDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  maxLength: number;
  rows: number;
  confirm: string;
  onSubmit: (text: string) => void;
}

function TextDialog(p: TextDialogProps) {
  const [value, setValue] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = value.trim();
    if (!text) return;
    p.onSubmit(text);
    setValue("");
    p.onOpenChange(false);
  };
  return (
    <Dialog.Root open={p.open} onOpenChange={p.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className={panel}>
          <Dialog.Title className="text-lg font-semibold">{p.title}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {p.description}
          </Dialog.Description>
          <form onSubmit={submit} className="mt-4 space-y-3">
            <textarea
              className="input min-h-0 resize-y"
              aria-label={p.label}
              placeholder={p.placeholder}
              rows={p.rows}
              maxLength={p.maxLength}
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
              }}
            />
            <div className="flex justify-end gap-2">
              <Dialog.Close type="button" className="btn-ghost">
                Cancel
              </Dialog.Close>
              <button type="submit" className="btn-primary" disabled={!value.trim()}>
                {p.confirm}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** "AI is writing…" with a Stop button, over the canvas while a request runs. */
export function AiStatusPill() {
  const running = useAiStore((s) => s.running);
  if (!running) return null;
  return (
    <div
      className="card absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 px-3 py-1.5 text-sm shadow"
      role="status"
    >
      <Sparkles className="h-4 w-4 animate-pulse text-brand-600" aria-hidden />
      <span>AI: {running}…</span>
      <button
        type="button"
        className="btn-ghost px-2 py-0.5 text-xs"
        onClick={() => useAiStore.getState().stop()}
      >
        <Square className="h-3 w-3" /> Stop
      </button>
    </div>
  );
}
