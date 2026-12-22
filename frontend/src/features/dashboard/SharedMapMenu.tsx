/** The ⋯ menu on a map shared with you: open it, or leave it. */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ExternalLink, LogOut, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMe } from "@/api/auth";
import { useRemoveMember } from "@/api/members";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";
import type { MapSummary } from "@/types/api";
import { menuContent, menuItem } from "./MapActionsMenu";

export function SharedMapMenu({ map }: { map: MapSummary }) {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const leave = useRemoveMember(map.id);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Menu.Root>
        <Menu.Trigger className="btn-ghost px-1.5 py-1" aria-label={`Actions for ${map.title}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={4} className={menuContent}>
            <Menu.Item className={menuItem} onSelect={() => navigate(`/maps/${map.id}`)}>
              <ExternalLink className="h-4 w-4" /> Open
            </Menu.Item>
            <Menu.Item className={menuItem} onSelect={() => setConfirming(true)}>
              <LogOut className="h-4 w-4" /> Leave map
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Leave “${map.title}”?`}
        description={`You won't be able to open it again unless ${map.owner_name ?? "its owner"} shares it with you.`}
        confirmLabel="Leave map"
        danger
        onConfirm={async () => {
          if (!me) return;
          try {
            await leave.mutateAsync(me.id);
            toast(`You left “${map.title}”`);
          } catch (e) {
            toast(e instanceof Error ? e.message : "Couldn't leave the map", "error");
          }
        }}
      />
    </>
  );
}
