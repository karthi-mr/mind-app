/** Connects the open map to its live room and keeps this tab's presence up to date. */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { membersKey } from "@/api/members";
import { mapsKey } from "@/api/maps";
import { toast } from "@/components/toastStore";
import { sheetsKey } from "@/features/editor/useSheets";
import { useDocStore } from "@/store/documentStore";
import { LiveConnection, reportPresence, setCurrentConnection } from "./connection";

export function useLive(
  mapId: string,
  enabled: boolean,
  /** Someone else saved a sheet of this map. */
  onSaved: (sheetId: string, revision: number) => void,
): void {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const savedRef = useRef(onSaved);
  useLayoutEffect(() => {
    savedRef.current = onSaved;
  });

  useEffect(() => {
    if (!enabled || !mapId) return;
    const conn = new LiveConnection(mapId, {
      onSaved: (sheetId, revision) => savedRef.current(sheetId, revision),
      onSheets: () => void qc.invalidateQueries({ queryKey: sheetsKey(mapId) }),
      onMembers: () => void qc.invalidateQueries({ queryKey: membersKey(mapId) }),
      onRemoved: (reason) => {
        toast(reason, "error");
        void qc.invalidateQueries({ queryKey: mapsKey });
        navigate("/maps");
      },
      onReconnect: () => {
        // Catch up on anything saved while we were disconnected.
        void qc.invalidateQueries({ queryKey: sheetsKey(mapId) });
        const sheetId = useDocStore.getState().sheetId;
        if (sheetId) savedRef.current(sheetId, Number.MAX_SAFE_INTEGER);
      },
    });
    setCurrentConnection(conn);
    const doc = useDocStore.getState();
    conn.setPresence({ sheetId: doc.sheetId, selection: doc.selection, editing: doc.editingId });
    const unsubscribe = useDocStore.subscribe((s, prev) => {
      if (
        s.selection !== prev.selection ||
        s.sheetId !== prev.sheetId ||
        s.editingId !== prev.editingId
      ) {
        reportPresence({
          sheetId: s.sheetId,
          selection: s.selection.slice(0, 50),
          editing: s.editingId,
          ...(s.sheetId !== prev.sheetId ? { cursor: null } : {}),
        });
      }
    });
    return () => {
      unsubscribe();
      setCurrentConnection(null);
      conn.close();
    };
  }, [mapId, enabled, qc, navigate]);
}
