/** New map: blank, from a skeleton (an empty structure) or from a template. */
import * as Dialog from "@radix-ui/react-dialog";
import { FilePlus2, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { deleteTemplate, templatesKey, useTemplates } from "@/api/library";
import { useCreateMap } from "@/api/maps";
import { SheetPreview } from "@/canvas/SheetPreview";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import type { TemplateSummary } from "@/types/api";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string | null;
  /** Create the map in this team's space. */
  teamId?: string | null;
}

type Tab = "blank" | "skeletons" | "templates";

const TABS: { id: Tab; label: string }[] = [
  { id: "blank", label: "Blank" },
  { id: "skeletons", label: "Skeletons" },
  { id: "templates", label: "Templates" },
];

const tabClass = (active: boolean) =>
  active
    ? "rounded-md bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-900 dark:bg-slate-800 dark:text-white"
    : "rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60";

export function NewMapDialog({ open, onOpenChange, folderId, teamId = null }: Props) {
  const [tab, setTab] = useState<Tab>("templates");
  const templates = useTemplates(open);
  const createMap = useCreateMap();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [removing, setRemoving] = useState<TemplateSummary | null>(null);

  const { skeletons, groups } = useMemo(() => {
    const all = templates.data ?? [];
    const byCategory = new Map<string, TemplateSummary[]>();
    for (const t of all.filter((x) => !x.is_skeleton)) {
      const key = t.is_builtin ? t.category : t.team_name ? `Team: ${t.team_name}` : "My templates";
      byCategory.set(key, [...(byCategory.get(key) ?? []), t]);
    }
    // Your own first, then your teams', then the built-in categories.
    const rank = (k: string) => (k === "My templates" ? 0 : k.startsWith("Team: ") ? 1 : 2);
    const ordered = [...byCategory.entries()].sort(
      ([a], [b]) => rank(a) - rank(b) || a.localeCompare(b),
    );
    return { skeletons: all.filter((t) => t.is_skeleton), groups: ordered };
  }, [templates.data]);

  const create = (template?: TemplateSummary) => {
    const title = template && !template.is_skeleton ? template.name : "Untitled map";
    createMap.mutate(
      {
        title,
        folder_id: folderId,
        ...(teamId ? { team_id: teamId } : {}),
        ...(template ? { template_id: template.id } : {}),
      },
      {
        onSuccess: (m) => {
          onOpenChange(false);
          navigate(`/maps/${m.id}`);
        },
        onError: (e) => toast(e.message, "error"),
      },
    );
  };

  const card = (t: TemplateSummary) => (
    <li key={t.id} className="group relative">
      <button
        className="card block w-full overflow-hidden text-left transition hover:shadow-md disabled:opacity-60"
        onClick={() => create(t)}
        disabled={createMap.isPending}
        aria-label={`Use ${t.name}`}
      >
        <SheetPreview sheet={t.preview} className="h-28 w-full" label={`${t.name} preview`} />
        <div className="border-t border-slate-200 p-2.5 dark:border-slate-800">
          <div className="truncate text-sm font-medium">{t.name}</div>
          <div className="truncate text-xs text-slate-500">{t.description}</div>
        </div>
      </button>
      {t.can_delete && (
        <button
          className="btn-ghost absolute right-1 top-1 bg-white/90 px-1.5 py-1 opacity-0 focus:opacity-100 group-hover:opacity-100 dark:bg-slate-900/90"
          aria-label={`Delete template ${t.name}`}
          onClick={() => setRemoving(t)}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content
          className="card fixed left-1/2 top-1/2 z-50 flex max-h-[88vh] w-[min(94vw,56rem)] -translate-x-1/2 -translate-y-1/2 flex-col p-0"
          aria-describedby={undefined}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
            <Dialog.Title className="text-lg font-semibold">New map</Dialog.Title>
            <Dialog.Close className="btn-ghost px-1.5" aria-label="Close">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex gap-1 px-5 pt-3" role="tablist" aria-label="Start from">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={tab === t.id}
                  className={tabClass(tab === t.id)}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4" role="tabpanel">
              {templates.isLoading && tab !== "blank" && (
                <p className="text-sm text-slate-500">Loading…</p>
              )}
              {tab === "blank" && (
                <button
                  className="card flex h-40 w-56 flex-col items-center justify-center gap-2 transition hover:shadow-md"
                  onClick={() => create()}
                  disabled={createMap.isPending}
                >
                  <FilePlus2 className="h-8 w-8 text-slate-400" aria-hidden />
                  <span className="text-sm font-medium">Blank map</span>
                </button>
              )}
              {tab === "skeletons" && (
                <>
                  <p className="mb-3 text-sm text-slate-500">
                    An empty shape of each structure, with placeholder topics to rename.
                  </p>
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {skeletons.map(card)}
                  </ul>
                </>
              )}
              {tab === "templates" && (
                <div className="space-y-5">
                  {groups.map(([category, list]) => (
                    <section key={category}>
                      <h3 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
                        {category}
                      </h3>
                      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                        {list.map(card)}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </div>
          <ConfirmDialog
            open={removing !== null}
            onOpenChange={(o) => !o && setRemoving(null)}
            title="Delete this template?"
            description={`“${removing?.name ?? ""}” will be removed from your templates. Maps made from it stay.`}
            confirmLabel="Delete template"
            danger
            onConfirm={async () => {
              if (!removing) return;
              await deleteTemplate(removing.id);
              await qc.invalidateQueries({ queryKey: templatesKey });
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
