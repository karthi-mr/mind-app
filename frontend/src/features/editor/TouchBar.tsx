/**
 * The actions a keyboard would do, as big buttons along the bottom. Shown on small screens and
 * wherever the main pointer is a finger (see .mf-touch-bar in index.css).
 */
import {
  ChevronsDownUp,
  CornerDownRight,
  Pencil,
  Plus,
  Redo2,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from "lucide-react";
import type { ReactNode } from "react";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";
import {
  addChildTopic,
  addSiblingTopic,
  deleteSelection,
  focusTopic,
  toggleCollapseSelection,
} from "./commands";

function Button({
  label,
  disabled,
  pressed,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="flex h-11 min-w-0 max-w-16 flex-1 items-center justify-center rounded-xl text-slate-700 transition active:bg-slate-900/10 disabled:opacity-35 dark:text-slate-200 dark:active:bg-white/15 [&>svg]:h-5 [&>svg]:w-5"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function TouchBar() {
  const canUndo = useDocStore((s) => s.past.length > 0);
  const canRedo = useDocStore((s) => s.future.length > 0);
  const readOnly = useDocStore((s) => s.readOnly);
  const one = useDocStore((s) => s.selection.length === 1);
  const any = useDocStore((s) => s.selection.length > 0 || s.item !== null);
  const foldable = useDocStore((s) =>
    s.selection.some((id) => (s.sheet?.topics[id]?.children.length ?? 0) > 0),
  );
  const { inspectorOpen, setInspectorOpen } = useUiStore();

  const edit = () => {
    const id = focusTopic();
    if (id) useDocStore.getState().startEditing(id);
  };
  return (
    <div
      role="toolbar"
      aria-label="Touch editing"
      className="mf-touch-bar shrink-0 justify-center gap-0.5 border-t border-slate-200/80 bg-white px-1 py-1 dark:border-white/10 dark:bg-slate-900"
    >
      {!readOnly && (
        <>
          <Button label="Add a subtopic" disabled={!one} onClick={addChildTopic}>
            <CornerDownRight />
          </Button>
          <Button label="Add a topic after" disabled={!one} onClick={() => addSiblingTopic()}>
            <Plus />
          </Button>
          <Button label="Edit text" disabled={!one} onClick={edit}>
            <Pencil />
          </Button>
          <Button label="Collapse or expand" disabled={!foldable} onClick={toggleCollapseSelection}>
            <ChevronsDownUp />
          </Button>
          <Button label="Delete selected" disabled={!any} onClick={deleteSelection}>
            <Trash2 />
          </Button>
          <Button
            label="Undo last change"
            disabled={!canUndo}
            onClick={() => useDocStore.getState().undo()}
          >
            <Undo2 />
          </Button>
          <Button
            label="Redo last change"
            disabled={!canRedo}
            onClick={() => useDocStore.getState().redo()}
          >
            <Redo2 />
          </Button>
        </>
      )}
      <Button
        label="Topic details"
        pressed={inspectorOpen}
        onClick={() => setInspectorOpen(!inspectorOpen)}
      >
        <SlidersHorizontal />
      </Button>
    </div>
  );
}
