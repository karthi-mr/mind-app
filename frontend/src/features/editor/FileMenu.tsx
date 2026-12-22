/** The map menu next to the title: share, export, version history and "save as template". */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronDown,
  Download,
  History,
  LayoutTemplate,
  Link2,
  ScrollText,
  Users,
} from "lucide-react";
import { useState } from "react";
import { saveAsTemplate, templatesKey } from "@/api/library";
import { useTeams } from "@/api/teams";
import { PromptDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import type { MapRole } from "@/types/api";

const item =
  "flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-sm outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800";

interface Props {
  mapId: string;
  title: string;
  saveNow: () => Promise<boolean>;
  onOpenHistory: () => void;
  onOpenChanges: () => void;
  onOpenStats: () => void;
  onOpenExport: () => void;
  onOpenShare: () => void;
  onOpenMembers: () => void;
  /** Your role: share links and versions are the owner's. */
  role: MapRole;
}

export function FileMenu({
  mapId,
  title,
  saveNow,
  onOpenHistory,
  onOpenChanges,
  onOpenStats,
  onOpenExport,
  onOpenShare,
  onOpenMembers,
  role,
}: Props) {
  const isOwner = role === "owner";
  const qc = useQueryClient();
  const [templateOpen, setTemplateOpen] = useState(false);
  const [category, setCategory] = useState("My templates");
  const [shareTeam, setShareTeam] = useState("");
  const teams = useTeams();

  return (
    <>
      <Menu.Root>
        <Menu.Trigger className="btn-ghost shrink-0 px-1.5" aria-label="Map menu" title="Map menu">
          <ChevronDown className="h-4 w-4" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="start" sideOffset={6} className="card z-50 min-w-52 p-1 shadow-lg">
            <Menu.Item className={item} onSelect={onOpenMembers}>
              <Users className="h-4 w-4" /> Share with people…
            </Menu.Item>
            {isOwner && (
              <Menu.Item className={item} onSelect={onOpenShare}>
                <Link2 className="h-4 w-4" /> Share link…
              </Menu.Item>
            )}
            <Menu.Item className={item} onSelect={onOpenExport}>
              <Download className="h-4 w-4" /> Export…
            </Menu.Item>
            <Menu.Item className={item} onSelect={onOpenChanges}>
              <ScrollText className="h-4 w-4" /> Change history…
            </Menu.Item>
            <Menu.Item className={item} onSelect={onOpenStats}>
              <BarChart3 className="h-4 w-4" /> Statistics…
            </Menu.Item>
            {isOwner && (
              <Menu.Item className={item} onSelect={onOpenHistory}>
                <History className="h-4 w-4" /> Version history…
              </Menu.Item>
            )}
            <Menu.Item className={item} onSelect={() => setTemplateOpen(true)}>
              <LayoutTemplate className="h-4 w-4" /> Save as template…
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <PromptDialog
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        title="Save as template"
        label="Template name"
        initial={title}
        description="Every sheet of this map is copied into a template you can start new maps from."
        confirmLabel="Save template"
        extra={
          <>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Category</span>
              <input
                className="input"
                value={category}
                maxLength={100}
                onChange={(e) => setCategory(e.target.value)}
              />
            </label>
            {(teams.data?.length ?? 0) > 0 && (
              <label className="mt-3 block text-sm">
                <span className="mb-1 block font-medium">Who can use it</span>
                <select
                  className="input"
                  value={shareTeam}
                  onChange={(e) => setShareTeam(e.target.value)}
                >
                  <option value="">Just me</option>
                  {teams.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      Everyone in {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        }
        onSubmit={async (name) => {
          try {
            if (!(await saveNow()))
              throw new Error("Your latest edits aren't saved yet; try again.");
            await saveAsTemplate(mapId, name, category.trim() || "My templates", shareTeam || null);
            await qc.invalidateQueries({ queryKey: templatesKey });
            toast(`Saved “${name}” as a template`);
          } catch (e) {
            toast(e instanceof Error ? e.message : "Couldn't save the template", "error");
          }
        }}
      />
    </>
  );
}
