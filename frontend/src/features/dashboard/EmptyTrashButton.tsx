/** "Empty trash": deletes every map in the trash for good, after one confirmation. */
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { ApiError } from "@/api/client";
import { useEmptyTrash } from "@/api/maps";
import { ConfirmDialog } from "@/components/Dialogs";
import { toast } from "@/components/toastStore";

interface Props {
  /** Maps in the trash, when known (not while a search narrows the list). */
  count: number | null;
  disabled?: boolean;
}

export function EmptyTrashButton({ count, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const empty = useEmptyTrash();
  const what =
    count === null ? "every map in the trash" : count === 1 ? "1 map" : `all ${count} maps`;

  const confirm = async () => {
    try {
      const deleted = await empty.mutateAsync();
      toast(
        deleted === 1 ? "Deleted 1 map for good" : `Deleted ${deleted} maps for good`,
        "success",
      );
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't empty the trash", "error");
    }
  };

  return (
    <>
      <button
        type="button"
        className="btn-ghost shrink-0 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
        disabled={disabled || empty.isPending}
        onClick={() => setOpen(true)}
      >
        <Trash2 className="h-4 w-4" />
        {empty.isPending ? "Emptying…" : "Empty trash"}
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Empty the trash?"
        description={`This deletes ${what} for good, with their sheets, versions and uploaded files. It can't be undone.`}
        confirmLabel="Empty trash"
        danger
        onConfirm={confirm}
      />
    </>
  );
}
