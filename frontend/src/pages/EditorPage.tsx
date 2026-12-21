import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMap } from "@/api/maps";
import { getSheet, listSheets } from "@/api/sheets";
import { MapCanvas } from "@/canvas/MapCanvas";
import { ZoomControls } from "@/canvas/ZoomControls";
import { FullPageSpinner } from "@/components/Spinner";
import { ConflictDialog } from "@/features/editor/ConflictDialog";
import { EditorTopBar } from "@/features/editor/EditorTopBar";
import { setUploadQueryClient } from "@/features/editor/uploads";
import { useAutosave } from "@/features/editor/useAutosave";
import { Inspector } from "@/features/inspector/Inspector";
import { useDocStore } from "@/store/documentStore";
import { isTypingTarget, resolveCommand } from "@/hooks/hotkeys";
import { BrainstormView } from "@/features/views/BrainstormView";
import { FindBar } from "@/features/views/FindBar";
import { GanttView } from "@/features/views/GanttView";
import { OutlineView } from "@/features/views/OutlineView";
import { PitchMode } from "@/features/views/PitchMode";
import { ZenExit } from "@/features/views/ZenExit";
import { openFind, setZen, showView, startPitch, toggleZen } from "@/features/views/viewCommands";
import { VIEW_KEYMAP } from "@/features/views/viewKeymap";
import { useViewStore } from "@/features/views/viewStore";

export function EditorPage() {
  const { mapId = "" } = useParams();
  const map = useMap(mapId);
  // Only trust the store once *this* page has loaded into it (it may hold a previous visit).
  const [loadedSheetId, setLoadedSheetId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // Views and modes start fresh for each map.
  useEffect(() => {
    useViewStore.getState().reset();
  }, [mapId]);

  // View shortcuts work wherever focus is on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const views = useViewStore.getState();
      if (views.pitch) return; // presentation mode has its own keys
      if (e.key === "Escape" && views.zen && !e.defaultPrevented && !isTypingTarget(e.target)) {
        setZen(false);
        return;
      }
      const command = resolveCommand(VIEW_KEYMAP, e);
      if (!command) return;
      e.preventDefault();
      if (command === "find") openFind();
      else if (command === "zen") toggleZen();
      else if (command === "present") startPitch();
      else if (command === "viewMap") showView("map");
      else if (command === "viewOutline") showView("outline");
      else if (command === "viewGantt") showView("gantt");
      else showView("brainstorm");
    };
    // Leaving browser full screen (Esc) also leaves zen and presentation mode.
    const onFullscreen = () => {
      if (document.fullscreenElement) return;
      const views = useViewStore.getState();
      if (views.zen) views.setZen(false);
      if (views.pitch) views.setPitch(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, []);

  useEffect(() => {
    setUploadQueryClient(queryClient);
    return () => setUploadQueryClient(null);
  }, [queryClient]);

  // Multiple sheets arrive in Phase 7; for now open the first one.
  const firstSheet = useQuery({
    // Not under ["maps"]: invalidating the map list must never reload content being edited.
    queryKey: ["editor-sheet", mapId],
    queryFn: async () => {
      const sheets = await listSheets(mapId);
      if (!sheets[0]) throw new Error("This map has no sheets");
      return getSheet(sheets[0].id);
    },
    // The document store owns the content once loaded; never refetch underneath it.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: "always",
  });

  useEffect(() => {
    const data = firstSheet.data;
    // Load once per visit: a late duplicate response must not replace edits made since.
    // (Conflict reloads go through useAutosave, not this effect.)
    if (!data || loadedSheetId === data.id) return;
    useDocStore
      .getState()
      .load({ mapId, sheetId: data.id, sheet: data.content, revision: data.revision });
    setLoadedSheetId(data.id);
  }, [firstSheet.data, mapId, loadedSheetId]);

  const sheetId = loadedSheetId;
  const autosave = useAutosave(sheetId);
  const view = useViewStore((s) => s.view);
  const zen = useViewStore((s) => s.zen);
  const pitch = useViewStore((s) => s.pitch);

  const error = map.error ?? firstSheet.error;
  if (error) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <p role="alert" className="text-red-600">
          {error.message}
        </p>
        <Link to="/maps" className="btn-primary">
          Back to my maps
        </Link>
      </div>
    );
  }
  if (!map.data || !sheetId) return <FullPageSpinner />;

  return (
    <div className="flex h-screen flex-col">
      {!zen && (
        <EditorTopBar
          mapId={mapId}
          title={map.data.title}
          status={autosave.status}
          error={autosave.error}
        />
      )}
      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1">
          {view === "map" && (
            <>
              <MapCanvas />
              {!zen && <ZoomControls />}
            </>
          )}
          {view === "outline" && <OutlineView />}
          {view === "gantt" && <GanttView />}
          {view === "brainstorm" && <BrainstormView />}
          {(view === "map" || view === "outline") && <FindBar />}
          {zen && <ZenExit />}
        </main>
        {!zen && <Inspector />}
      </div>
      {pitch && <PitchMode />}
      <ConflictDialog
        open={autosave.status === "conflict"}
        onReload={autosave.reloadFromServer}
        onKeepMine={autosave.keepMine}
      />
    </div>
  );
}
