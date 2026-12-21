/**
 * The open map's sheets: which one is open (the `?sheet=` URL parameter, else the first),
 * and the add / rename / duplicate / delete / reorder actions. Switching sheets saves the
 * current one first, so its edits can't be lost.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import {
  createSheet,
  deleteSheet,
  duplicateSheet,
  listSheets,
  renameSheet,
  reorderSheets,
} from "@/api/sheets";
import { toast } from "@/components/toastStore";
import type { SheetSummary } from "@/types/sheet";

export const sheetsKey = (mapId: string) => ["editor-sheets", mapId] as const;

export interface SheetActions {
  sheets: SheetSummary[] | undefined;
  error: Error | null;
  currentId: string | null;
  switchTo: (id: string, topicId?: string) => Promise<boolean>;
  add: () => Promise<void>;
  rename: (id: string, title: string) => Promise<void>;
  duplicate: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  reorder: (ids: string[]) => Promise<void>;
  refresh: () => Promise<void>;
}

const UNSAVED = "This sheet couldn't be saved yet, so it stays open. Try again in a moment.";

function failed(e: unknown) {
  toast(e instanceof Error ? e.message : "Something went wrong", "error");
}

export function moveInOrder(ids: string[], id: string, to: number): string[] {
  const rest = ids.filter((x) => x !== id);
  const at = Math.max(0, Math.min(to, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

export function useSheets(mapId: string, saveNow: () => Promise<boolean>): SheetActions {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const list = useQuery({
    queryKey: sheetsKey(mapId),
    queryFn: () => listSheets(mapId),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: "always",
  });
  const requested = params.get("sheet");
  const sheets = list.data;
  const currentId = sheets?.find((s) => s.id === requested)?.id ?? sheets?.[0]?.id ?? null;

  const setList = useCallback(
    (next: SheetSummary[]) => qc.setQueryData(sheetsKey(mapId), next),
    [qc, mapId],
  );
  const refresh = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: sheetsKey(mapId) });
  }, [qc, mapId]);

  const go = useCallback(
    (id: string, topicId?: string) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("sheet", id);
          if (topicId) next.set("topic", topicId);
          else next.delete("topic");
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const switchTo = useCallback(
    async (id: string, topicId?: string) => {
      if (id === currentId) {
        if (topicId) go(id, topicId);
        return true;
      }
      if (!(await saveNow())) {
        toast(UNSAVED, "error");
        return false;
      }
      go(id, topicId);
      return true;
    },
    [currentId, saveNow, go],
  );

  const add = useCallback(async () => {
    try {
      if (!(await saveNow())) return toast(UNSAVED, "error");
      const created = await createSheet(mapId);
      setList([...(sheets ?? []), created]);
      go(created.id);
    } catch (e) {
      failed(e);
    }
  }, [saveNow, mapId, setList, sheets, go]);

  const rename = useCallback(
    async (id: string, title: string) => {
      try {
        const updated = await renameSheet(id, title);
        setList((sheets ?? []).map((s) => (s.id === id ? updated : s)));
      } catch (e) {
        failed(e);
      }
    },
    [setList, sheets],
  );

  const duplicate = useCallback(
    async (id: string) => {
      try {
        // The copy is made on the server, so it must have this sheet's latest edits.
        if (!(await saveNow())) return toast(UNSAVED, "error");
        const copy = await duplicateSheet(id);
        await refresh();
        go(copy.id);
      } catch (e) {
        failed(e);
      }
    },
    [saveNow, refresh, go],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!sheets || sheets.length < 2) return;
      try {
        if (id === currentId) {
          const index = sheets.findIndex((s) => s.id === id);
          const neighbour = sheets[index + 1] ?? sheets[index - 1];
          if (!(await saveNow())) return toast(UNSAVED, "error");
          await deleteSheet(id);
          if (neighbour) go(neighbour.id);
        } else {
          await deleteSheet(id);
        }
        setList(sheets.filter((s) => s.id !== id).map((s, position) => ({ ...s, position })));
      } catch (e) {
        failed(e);
      }
    },
    [sheets, currentId, saveNow, go, setList],
  );

  const reorder = useCallback(
    async (ids: string[]) => {
      if (!sheets) return;
      const byId = new Map(sheets.map((s) => [s.id, s]));
      const before = sheets;
      setList(
        ids.flatMap((id, position) => {
          const s = byId.get(id);
          return s ? [{ ...s, position }] : [];
        }),
      );
      try {
        setList(await reorderSheets(mapId, ids));
      } catch (e) {
        setList(before);
        failed(e);
      }
    },
    [sheets, setList, mapId],
  );

  return {
    sheets,
    error: list.error,
    currentId,
    switchTo,
    add,
    rename,
    duplicate,
    remove,
    reorder,
    refresh,
  };
}
