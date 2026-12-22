import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMap } from "@/api/maps";
import { getSheet } from "@/api/sheets";
import { MapCanvas } from "@/canvas/MapCanvas";
import { ZoomControls } from "@/canvas/ZoomControls";
import { FullPageSpinner } from "@/components/Spinner";
import { ConflictDialog } from "@/features/editor/ConflictDialog";
import { EditorTopBar } from "@/features/editor/EditorTopBar";
import { ExportDialog } from "@/features/editor/ExportDialog";
import { FileMenu } from "@/features/editor/FileMenu";
import { ShareDialog } from "@/features/share/ShareDialog";
import { MembersDialog } from "@/features/share/MembersDialog";
import { useLive } from "@/features/live/useLive";
import { AiStatusPill } from "@/features/ai/AiMenu";
import { useThumbnail } from "@/features/editor/useThumbnail";
import { TouchBar } from "@/features/editor/TouchBar";
import { SheetTabs } from "@/features/editor/SheetTabs";
import { useSheetNav } from "@/features/editor/sheetNav";
import { sheetsKey, useSheets } from "@/features/editor/useSheets";
import { VersionHistory } from "@/features/editor/VersionHistory";
import { ChangeHistory } from "@/features/editor/ChangeHistory";
import { flashTopic } from "@/features/editor/topicLink";
import { StatsDialog } from "@/features/stats/StatsDialog";
import { recordRecentMap } from "@/lib/recent";
import { setUploadQueryClient } from "@/features/editor/uploads";
import { restoreQueued } from "@/features/editor/offlineSync";
import { useAutosave } from "@/features/editor/useAutosave";
import { useEditorPaletteActions } from "@/features/palette/editorActions";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { toast } from "@/components/toastStore";
import { Inspector } from "@/features/inspector/Inspector";
import { useDocStore } from "@/store/documentStore";
import { isTypingTarget, resolveCommand } from "@/hooks/hotkeys";
import { BrainstormView } from "@/features/views/BrainstormView";
import { FindBar } from "@/features/views/FindBar";
import { BoardView } from "@/features/views/BoardView";
import { GanttView } from "@/features/views/GanttView";
import { StudyMode } from "@/features/study/StudyMode";
import { TableView } from "@/features/views/TableView";
import { OutlineView } from "@/features/views/OutlineView";
import { PitchMode } from "@/features/views/PitchMode";
import { ZenExit } from "@/features/views/ZenExit";
import { FocusTimer } from "@/features/views/FocusTimer";
import {
  openFind,
  revealTopic,
  setZen,
  showView,
  startPitch,
  startStudy,
  toggleZen,
} from "@/features/views/viewCommands";
import { VIEW_KEYMAP } from "@/features/views/viewKeymap";
import { useViewStore } from "@/features/views/viewStore";
import type { SheetSummary } from "@/types/sheet";

export function EditorPage() {
  const { mapId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const map = useMap(mapId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  // Only trust the store once *this* page has loaded into it (it may hold a previous visit).
  const [loadedSheetId, setLoadedSheetId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // Views and modes start fresh for each map.
  useEffect(() => {
    useViewStore.getState().reset();
    recordRecentMap(mapId);
  }, [mapId]);

  // View shortcuts work wherever focus is on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const views = useViewStore.getState();
      if (views.pitch || views.study) return; // these modes have their own keys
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
      else if (command === "viewBoard") showView("board");
      else if (command === "viewTable") showView("table");
      else if (command === "study") startStudy();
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

  const openHistory = useCallback(() => setHistoryOpen(true), []);
  const openExport = useCallback(() => setExportOpen(true), []);
  const openShare = useCallback(() => setShareOpen(true), []);
  useEditorPaletteActions({ history: openHistory, exportMap: openExport, share: openShare });

  const autosave = useAutosave(loadedSheetId);
  const sheets = useSheets(mapId, autosave.saveNow);
  const wanted = sheets.currentId;
  const role = map.data?.role ?? "owner";

  // Viewers of a shared map can look around but not change anything.
  useEffect(() => {
    useDocStore.getState().setReadOnly(role === "viewer");
    return () => useDocStore.getState().setReadOnly(false);
  }, [role]);

  // Live editing: others' saves of the open sheet are merged in; other sheets reload later.
  const { syncRemote } = autosave;
  const onRemoteSave = useCallback(
    (savedSheetId: string, revision: number) => {
      if (savedSheetId === useDocStore.getState().sheetId) void syncRemote(revision);
    },
    [syncRemote],
  );
  useLive(mapId, !!map.data, onRemoteSave);

  useEffect(() => {
    useSheetNav.setState({
      sheets: sheets.sheets ?? [],
      currentId: loadedSheetId,
      switchTo: sheets.switchTo,
    });
  }, [sheets.sheets, sheets.switchTo, loadedSheetId]);
  useEffect(() => () => useSheetNav.setState({ sheets: [], currentId: null }), []);

  const sheetQuery = useQuery({
    // Not under ["maps"]: invalidating the map list must never reload content being edited.
    queryKey: ["editor-sheet", wanted],
    queryFn: () => getSheet(wanted ?? ""),
    enabled: wanted !== null,
    // The document store owns the content once loaded; never refetch underneath it.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: "always",
  });

  useEffect(() => {
    const data = sheetQuery.data;
    // Load once per sheet visit: a late duplicate response must not replace edits made since.
    // (Conflict reloads and version restores go through useAutosave, not this effect.)
    if (!data || data.id !== wanted || loadedSheetId === data.id) return;
    useDocStore
      .getState()
      .load({ mapId, sheetId: data.id, sheet: data.content, revision: data.revision });
    // A drill-down or filter belongs to the sheet it was set on.
    useViewStore.setState({ drillRoot: null, filter: { markers: [], labels: [] } });
    setLoadedSheetId(data.id);
  }, [sheetQuery.data, wanted, mapId, loadedSheetId]);

  // Edits made offline on an earlier visit (kept in IndexedDB) come back as one undo step.
  useEffect(() => {
    if (!loadedSheetId) return;
    void restoreQueued(loadedSheetId).then((restored) => {
      if (restored) toast("Restored changes you made while offline", "success");
    });
  }, [loadedSheetId]);

  // ?topic=… (from search results or a link): select and show that topic once loaded.
  const topicParam = params.get("topic");
  useEffect(() => {
    if (!topicParam || !loadedSheetId || loadedSheetId !== wanted) return;
    if (useDocStore.getState().sheet?.topics[topicParam]) {
      useDocStore.getState().select([topicParam]);
      revealTopic(topicParam);
      flashTopic(topicParam);
    }
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("topic");
        return next;
      },
      { replace: true },
    );
  }, [topicParam, loadedSheetId, wanted, setParams]);

  const onRestored = async () => {
    const before = loadedSheetId;
    await sheets.refresh();
    const now = queryClient.getQueryData<SheetSummary[]>(sheetsKey(mapId)) ?? [];
    // The open sheet may not exist in the restored version; then the first one opens.
    if (before && now.some((s) => s.id === before)) {
      await autosave.reloadFromServer();
    }
  };

  const sheetId = loadedSheetId;
  useThumbnail(
    mapId,
    sheetId,
    !!sheetId && sheets.sheets?.[0]?.id === sheetId,
    !!map.data?.thumbnail_path,
  );
  const view = useViewStore((s) => s.view);
  const zen = useViewStore((s) => s.zen);
  const pitch = useViewStore((s) => s.pitch);
  const study = useViewStore((s) => s.study);

  const error = map.error ?? sheets.error ?? sheetQuery.error;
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
  const switching = wanted !== loadedSheetId;

  return (
    <div className="flex h-dvh flex-col">
      {!zen && (
        <EditorTopBar
          mapId={mapId}
          title={map.data.title}
          status={autosave.status}
          error={autosave.error}
          role={role}
          fileMenu={
            <FileMenu
              mapId={mapId}
              role={role}
              onOpenMembers={() => setMembersOpen(true)}
              title={map.data.title}
              saveNow={autosave.saveNow}
              onOpenHistory={() => setHistoryOpen(true)}
              onOpenChanges={() => setChangesOpen(true)}
              onOpenStats={() => setStatsOpen(true)}
              onOpenExport={() => setExportOpen(true)}
              onOpenShare={() => setShareOpen(true)}
            />
          }
        />
      )}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="relative min-h-0 min-w-0 flex-1" aria-busy={switching}>
            <ErrorBoundary area={`${view} view`} resetKeys={[view, loadedSheetId]}>
              {view === "map" && (
                <>
                  <MapCanvas />
                  {!zen && <ZoomControls />}
                </>
              )}
              {view === "outline" && <OutlineView />}
              {view === "gantt" && <GanttView />}
              {view === "board" && <BoardView />}
              {view === "brainstorm" && <BrainstormView />}
              {view === "table" && <TableView />}
            </ErrorBoundary>
            {(view === "map" || view === "outline") && <FindBar />}
            {zen && <ZenExit />}
            <FocusTimer />
            <AiStatusPill />
            {switching && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/60 dark:bg-slate-950/60">
                <span className="text-sm text-slate-500">Opening sheet…</span>
              </div>
            )}
          </main>
          {view === "map" && <TouchBar />}
          {!zen && <SheetTabs actions={sheets} />}
        </div>
        {!zen && (
          <ErrorBoundary area="inspector" resetKeys={[loadedSheetId]}>
            <Inspector />
          </ErrorBoundary>
        )}
      </div>
      {pitch && (
        <ErrorBoundary area="presentation">
          <PitchMode />
        </ErrorBoundary>
      )}
      {study && (
        <ErrorBoundary area="study mode">
          <StudyMode key={`${sheetId}:${study}`} topicId={study} sheetId={sheetId} />
        </ErrorBoundary>
      )}
      <ShareDialog
        mapId={mapId}
        title={map.data.title}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
      <MembersDialog mapId={mapId} role={role} open={membersOpen} onOpenChange={setMembersOpen} />
      <ExportDialog
        mapId={mapId}
        mapTitle={map.data.title}
        sheetTitle={sheets.sheets?.find((s) => s.id === loadedSheetId)?.title ?? ""}
        open={exportOpen}
        onOpenChange={setExportOpen}
        saveNow={autosave.saveNow}
      />
      <VersionHistory
        mapId={mapId}
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        saveNow={autosave.saveNow}
        onRestored={() => void onRestored()}
      />
      <StatsDialog open={statsOpen} onOpenChange={setStatsOpen} />
      <ChangeHistory
        mapId={mapId}
        open={changesOpen}
        onOpenChange={setChangesOpen}
        saveNow={autosave.saveNow}
        onUndone={onRemoteSave}
      />
      <ConflictDialog
        open={autosave.status === "conflict"}
        onReload={autosave.reloadFromServer}
        onKeepMine={autosave.keepMine}
      />
    </div>
  );
}
