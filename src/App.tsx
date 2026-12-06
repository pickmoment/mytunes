import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import {
  Activity,
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  ChevronRight,
  Headphones,
  LayoutGrid,
  ListMusic,
  LoaderCircle,
  Menu,
  Music2,
  Palette,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
  X,
  ListPlus,
  Pencil,
} from "lucide-react";
import type { Playlist, Track } from "./types";
import { totalTime } from "./library";
import { useLibrary } from "./useLibrary";
import { useLibraryImport } from "./useLibraryImport";
import { themes } from "./theme";
import { useTheme } from "./useTheme";
import { useTypography } from "./typography";
import { usePlaylistManager } from "./usePlaylistManager";
import LyricsPanel from "./LyricsPanel";
import { LYRICS_VERSION } from "./lyrics";
import { normalizeTags } from "./tags";
import { IconButton } from "./ui";
import Player from "./Player";
import TrackCollection from "./TrackCollection";
import QueuePanel from "./QueuePanel";
import Sidebar from "./Sidebar";
import { usePlayback } from "./usePlayback";
const TrackDetailsDialog = lazy(() => import("./TrackDetailsDialog"));
import AppearanceDialog from "./AppearanceDialog";
import PlaylistComposerDialog from "./PlaylistComposerDialog";
import PlaylistRenameDialog from "./PlaylistRenameDialog";
import AddMusicDialog from "./AddMusicDialog";
import AboutDialog from "./AboutDialog";
import BulkTagsDialog from "./BulkTagsDialog";
import { useLibraryView } from "./useLibraryView";
import { usePlayerShortcuts } from "./usePlayerShortcuts";
import LibraryToolbar from "./LibraryToolbar";
import SelectionToolbar from "./SelectionToolbar";

const DeleteTracksDialog = lazy(() => import("./DeleteTracksDialog"));
const SharedLinksDialog = lazy(() => import("./SharedLinksDialog"));
const ExportLinksDialog = lazy(() => import("./ExportLinksDialog"));
type Modal =
  "add" | "playlist" | "about" | "theme" | "rename-playlist" | "tags" | "export-links" | null;
export default function App() {
  const { typography, selectTypography } = useTypography();
  const { theme, selectTheme } = useTheme();
  const currentTheme = themes.find((t) => t.id === theme)!;
  const [toast, setToast] = useState("");
  const notify = useCallback((message: string) => setToast(message), []);
  const library = useLibrary(notify);
  const {
    tracks,
    tracksRef,
    tracksById,
    historySaving,
    applyListeningHistory,
    lyricsLoadingId,
    lyricsRequests,
    loadTrackLyrics,
    toggleFavorite,
  } = library;
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [addTab, setAddTab] = useState<"file" | "url">("file");
  const [modal, setModal] = useState<Modal>(null);
  const [editing, setEditing] = useState<Track | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteTargets, setDeleteTargets] = useState<Track[] | null>(null);
  const [deletionError, setDeletionError] = useState("");
  const deletionBusy = useRef(false);
  const [sharedHash, setSharedHash] = useState<string | null>(() => new URLSearchParams(window.location.hash.slice(1)).has("share") ? window.location.hash : null);
  useEffect(() => {
    const receive = () => {
      const hash = window.location.hash;
      const shared = new URLSearchParams(hash.slice(1)).has("share");
      setSharedHash(shared ? hash : null);
      if (shared) { setModal(null); setEditing(null); }
    };
    window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);
  const closeShared = useCallback(() => {
    setSharedHash(null);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    hash.delete("share");
    history.replaceState(null, "", window.location.pathname + window.location.search + (hash.size ? `#${hash}` : ""));
  }, []);
  const [queueOpen, setQueueOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const libraryView = useLibraryView(tracks, tracksById, playlists);
  const {
    view,
    setView,
    filters,
    resetFilters,
    layout,
    setLayout,
    selectedTrackIds,
    setSelectedTrackIds,
    selectedPlaylist,
    recentTracks,
    baseTracks,
    visibleTracks,
    hiddenTracks,
    results,
    selectedTracks,
    allVisibleSelected,
    hasHiddenSelection,
    title,
    toggleTrackSelection,
    toggleVisibleSelection,
  } = libraryView;
  const tagSuggestions = useMemo(
    () => normalizeTags(tracks.flatMap((track) => track.tags ?? [])),
    [tracks],
  );
  const closeModal = useCallback(() => setModal(null), []);
  const closeEdit = useCallback(() => setEditing(null), []);

  const playlistManager = usePlaylistManager({
    playlists,
    setPlaylists,
    tracksById,
    selectedPlaylist,
    setSelectedTrackIds,
    changeView,
    closeModal,
    notify,
    onOpenComposer: () => {
      setEditing(null);
      setSidebarOpen(false);
      setModal("playlist");
    },
    onDeleted: () => setView("library"),
    onOpenRename: () => {
      setSidebarOpen(false);
      setModal("rename-playlist");
    },
  });
  const { playlistWriteBusy, playlistTargetHint, setPlaylistTargetHint, openPlaylistComposer, removeFromCurrentPlaylist, deletePlaylist, openPlaylistRename, persistPlaylistMove } = playlistManager;

  const importer = useLibraryImport({
    library,
    setPlaylists,
    notify,
    closeModal,
    fileRef,
  });
  const { ready, busy, importFiles } = importer;

  const playback = usePlayback({
    ready,
    tracksRef,
    results,
    notify,
    onRecord: applyListeningHistory,
    onDuration: library.updateDuration,
  });
  const {
    audioRef,
    currentId,
    playing,
    queue,
    startTrack,
    playResults,
    next,
    togglePlayback,
    seekBy,
  } = playback;
  const current = currentId ? tracksById.get(currentId) : undefined;
  usePlayerShortcuts(searchRef, {
    toggle: togglePlayback,
    seek: seekBy,
    skip: next,
  });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const track = tracksRef.current.find((item) => item.id === currentId);
    if (
      lyricsOpen &&
      track &&
      (!track.lyricsStatus || track.lyricsVersion !== LYRICS_VERSION)
    )
      void loadTrackLyrics(track);
  }, [lyricsOpen, currentId]);

  async function manageListeningHistory(action: "remove" | "reset", ids: string[]) {
    const saved = await library.manageListeningHistory(action, ids);
    if (saved && action === "remove") {
      const removed = new Set(ids);
      setSelectedTrackIds((previous) => previous.filter((id) => !removed.has(id)));
    }
  }

  async function removeLibraryTracks(targets: Track[]) {
    if (!targets.length || deletionBusy.current) return;
    if (playlistWriteBusy.current) {
      notify("플레이리스트 작업이 끝난 뒤 다시 삭제해 주세요.");
      return;
    }
    const ids = [...new Set(targets.map(track => track.id))];
    setDeletionError("");
    deletionBusy.current = true;
    playlistWriteBusy.current = true;
    setDeleting(true);
    try {
      await library.deleteTracks(ids);
      const removed = new Set(ids);
      ids.forEach(id => playback.removeFromQueue(id));
      setPlaylists(previous => previous.map(list => ({ ...list, trackIds: list.trackIds.filter(id => !removed.has(id)) })));
      setSelectedTrackIds(previous => previous.filter(id => !removed.has(id)));
      setEditing(previous => previous && removed.has(previous.id) ? null : previous);
      setDeleteTargets(null);
      notify(`${ids.length}곡을 라이브러리에서 삭제했어요.`);
    } catch {
      setDeletionError("삭제하지 못했습니다. 선택한 곡은 유지됩니다. 다시 시도해 주세요.");
    } finally {
      deletionBusy.current = false;
      playlistWriteBusy.current = false;
      setDeleting(false);
    }
  }
  function requestDeleteTracks(targets: Track[]) {
    if (deletionBusy.current || !targets.length) return;
    setDeletionError("");
    setDeleteTargets([...new Map(targets.map(track => [track.id, track])).values()]);
  }
  async function removeTrack(track: Track) { requestDeleteTracks([track]); }
  function chooseSongsForPlaylist() {
    if (!selectedPlaylist) return;
    const id = selectedPlaylist.id;
    changeView("library");
    setPlaylistTargetHint(id);
    searchRef.current?.focus();
  }
  function changeView(nextView: string) {
    libraryView.changeView(nextView);
    setSidebarOpen(false);
    setPlaylistTargetHint(undefined);
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length)
      void importFiles([...e.dataTransfer.files]);
  }
  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDrop={onDrop}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        accept="audio/*,.flac,.m4a,.opus,.aiff,.aif"
        hidden
        onChange={(e) => void importFiles([...(e.target.files || [])])}
      />
      {sidebarOpen && (
        <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />
      )}
      <Sidebar
        open={sidebarOpen}
        view={view}
        tracks={tracks}
        playlists={playlists}
        ready={ready}
        recentCount={recentTracks.length}
        mutationBusy={playlistWriteBusy}
        changeView={changeView}
        onCreatePlaylist={() =>
          openPlaylistComposer(
            results.map((track) => track.id),
            true,
          )
        }
        openPlaylistRename={openPlaylistRename}
        persistPlaylistMove={persistPlaylistMove}
        onAbout={() => setModal("about")}
      />
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <IconButton
              label="메뉴 열기"
              className="mobile-menu"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={21} />
            </IconButton>
            <span className="breadcrumb-icon">
              <Headphones size={17} />
            </span>
            <span>내 음악 공간</span>
            <ChevronRight size={13} />
            <strong>{selectedPlaylist ? "플레이리스트" : "라이브러리"}</strong>
          </div>
          <div className="topbar-right">
            <button
              className="theme-trigger"
              onClick={() => setModal("theme")}
              aria-label={`디자인 설정, 현재 ${currentTheme.name} 테마`}
            >
              <Palette size={16} />
              <span>{currentTheme.name}</span>
              <ChevronDown size={12} />
            </button>
            <span className="private-badge">
              <span className="status-dot" /> LOCAL FIRST
            </span>
            <div className="avatar">M</div>
          </div>
        </header>
        <main>
          <section className="library-intro" aria-label="내 음악 컬렉션">
            <span className="intro-mark" aria-hidden="true"><AudioLines size={20} /></span>
            <div className="intro-copy">
              <span className="intro-eyebrow">MY COLLECTION</span>
              <h1>내 음악, 나만의 흐름<span>.</span></h1>
              <div className="intro-metrics" role="group" aria-label="라이브러리 요약">
                <span><Music2 size={12} /><strong>{visibleTracks.length}</strong>곡</span>
                <span><Activity size={12} />BPM <strong>{visibleTracks.filter(track => !!track.bpm).length}</strong>곡</span>
                <span><ListMusic size={12} />목록 <strong>{playlists.length}</strong>개</span>
              </div>
            </div>
            <div className="intro-record-art" aria-hidden="true">
              <div className="intro-record"><span className="intro-record-label"><AudioLines size={12} /><small>mytunes</small></span></div>
              <div className="intro-sleeve"><strong>IN YOUR<br />OWN</strong><i>rhythm.</i><span>MYTUNES</span></div>
            </div>
            <button className="primary add-main" onClick={() => { setAddTab("file"); setModal("add"); }} disabled={!!busy || !ready}><Plus size={16} />음악 추가</button>
          </section>
          <section className="library-section" aria-label={title}>
            <div className="section-heading">
              <div className="section-title">
                <h2>{title}</h2>
                <span className="count-pill">{baseTracks.length}</span>
                {selectedPlaylist && (
                  <IconButton
                    label="플레이리스트 이름 수정"
                    onClick={() => openPlaylistRename(selectedPlaylist)}
                  >
                    <Pencil size={15} />
                  </IconButton>
                )}
                {selectedPlaylist && (
                  <button
                    className="playlist-add-songs"
                    onClick={chooseSongsForPlaylist}
                  >
                    <Plus size={14} />곡 추가
                  </button>
                )}
                {selectedPlaylist && (
                  <IconButton
                    label="플레이리스트 삭제"
                    onClick={() => void deletePlaylist()}
                  >
                    <Trash2 size={16} />
                  </IconButton>
                )}
              </div>
              <div className="view-toggle">
                <IconButton
                  label="목록으로 보기"
                  aria-pressed={layout === "list"}
                  className={layout === "list" ? "selected" : ""}
                  onClick={() => setLayout("list")}
                >
                  <ListMusic size={17} />
                </IconButton>
                <IconButton
                  label="격자로 보기"
                  aria-pressed={layout === "grid"}
                  className={layout === "grid" ? "selected" : ""}
                  onClick={() => setLayout("grid")}
                >
                  <LayoutGrid size={16} />
                </IconButton>
              </div>
            </div>
            <LibraryToolbar
              onExportLinks={() => setModal("export-links")}
              filters={filters} updateFilter={libraryView.updateFilter} resetFilters={resetFilters}
              sort={libraryView.sort} setSort={libraryView.setSort}
              showFilters={libraryView.showFilters} setShowFilters={libraryView.setShowFilters}
              activeFilters={libraryView.activeFilters} baseTracks={baseTracks}
              availableTags={libraryView.availableTags} searchRef={searchRef}
            />
            <div className="result-toolbar">
              {selectedTracks.length ? (
                  <SelectionToolbar
                    layout={layout} selectedCount={selectedTracks.length} hasResults={results.length > 0}
                    allVisibleSelected={allVisibleSelected} hasHiddenSelection={hasHiddenSelection}
                    inPlaylist={!!selectedPlaylist} inRecent={view === "recent"} historySaving={historySaving}
                    hiddenView={view === "hidden"}
                    deleting={deleting}
                    onDeleteSelected={() => requestDeleteTracks(selectedTracks)}
                    onSetHidden={hidden => { void library.setTracksHidden(selectedTracks.map(track => track.id), hidden).then(saved => { if (saved) setSelectedTrackIds([]); }); }}
                    toggleVisibleSelection={toggleVisibleSelection}
                    onAddToPlaylist={() => openPlaylistComposer(selectedTracks.map((track) => track.id))}
                    onRemoveFromPlaylist={() => void removeFromCurrentPlaylist(selectedTracks.map((track) => track.id))}
                    onRemoveRecent={() => void manageListeningHistory("remove", selectedTracks.map((track) => track.id))}
                    onResetPlayCounts={() => void manageListeningHistory("reset", selectedTracks.map((track) => track.id))}
                    onEditTags={() => setModal("tags")} onClearSelection={() => setSelectedTrackIds([])}
                  />
              ) : <div className="result-actions">
                {layout === "grid" && !!results.length && <label className="select-visible"><input type="checkbox" checked={allVisibleSelected} onChange={toggleVisibleSelection} aria-label="현재 결과 전체 선택" />전체 선택</label>}
                <button
                  className="play-all"
                  disabled={!results.some(track => !track.hidden)}
                  onClick={() => playResults()}
                >
                  <Play size={13} fill="currentColor" />
                  전체 재생
                </button>
                <IconButton
                  label="검색 결과 셔플 재생"
                  disabled={!results.some(track => !track.hidden)}
                  onClick={() => playResults(true)}
                >
                  <Shuffle size={16} />
                </IconButton>
              </div>}
              {!selectedTracks.length && <span className="result-summary">
                {results.length}곡<span>·</span>
                {totalTime(results)}
              </span>}
            </div>
            {playlistTargetHint &&
              playlists.some((p) => p.id === playlistTargetHint) && (
                <div className="playlist-target-hint">
                  <ListPlus size={15} />
                  <span>
                    “{playlists.find((p) => p.id === playlistTargetHint)!.name}
                    ”에 담을 음악을 골라 보세요.
                  </span>
                  <IconButton
                    label="추가할 플레이리스트 지정 해제"
                    onClick={() => setPlaylistTargetHint(undefined)}
                  >
                    <X size={14} />
                  </IconButton>
                </div>
              )}
            {busy && (
              <div className="analysis-progress" role="status">
                <LoaderCircle size={15} className="spin" />
                <span>{busy}</span>
                <span className="analysis-local">이 기기에서 처리 중</span>
              </div>
            )}
            {!ready ? (
              <div className="empty-state">
                <LoaderCircle className="spin" />
                <h3>음악 공간을 여는 중이에요</h3>
              </div>
            ) : !results.length ? (
              <div className="empty-state">
                <div className="empty-art">
                  {baseTracks.length || view === "favorites" ? (
                    <Search size={28} />
                  ) : (
                    <AudioLines size={32} />
                  )}
                  <span className="empty-art-dot">
                    <Plus size={11} />
                  </span>
                </div>
                <h3>
                  {view === "library" && !baseTracks.length && hiddenTracks.length
                    ? "모든 음악이 숨겨져 있어요"
                    : baseTracks.length
                    ? "아직 이 조합의 음악이 없어요"
                    : view === "hidden"
                      ? "숨긴 음악이 없어요"
                      : view === "recent"
                      ? "아직 재생한 음악이 없어요"
                      : view === "favorites"
                        ? "마음에 드는 음악을 모아 보세요"
                        : selectedPlaylist
                          ? "아직 음악이 없는 플레이리스트예요"
                          : "첫 번째 음악을 만나 볼까요?"}
                </h3>
                <p>
                  {view === "library" && !baseTracks.length && hiddenTracks.length
                    ? "숨긴 음악에서 구간 정보를 편집하거나 곡을 다시 표시할 수 있어요."
                    : baseTracks.length
                    ? "검색어나 필터를 조금 바꿔 보세요."
                    : view === "hidden"
                      ? "곡 정보나 여러 곡 선택 작업에서 숨기기를 사용할 수 있어요."
                      : view === "recent"
                      ? "음악을 재생하면 최근 들은 순서대로 이곳에 모여요."
                      : view === "favorites"
                        ? "음악 옆 하트를 누르면 이곳에 차곡차곡 모여요."
                        : selectedPlaylist
                          ? "라이브러리에서 음악을 고르고, 곡 옆 + 버튼으로 이 목록에 담아 보세요."
                          : "음악 파일을 이곳에 놓거나, 링크로 추가해 보세요."}
                </p>
                {baseTracks.length ? (
                  <button
                    className="secondary"
                    onClick={() => resetFilters()}
                  >
                    <X size={15} />
                    검색 · 필터 초기화
                  </button>
                ) : (
                  <button
                    className="empty-add"
                    onClick={() => {
                      if (view === "library" && hiddenTracks.length) changeView("hidden");
                      else if (selectedPlaylist) chooseSongsForPlaylist();
                      else if (view !== "library") changeView("library");
                      else setModal("add");
                    }}
                  >
                    {view === "library" && hiddenTracks.length ? <>숨긴 음악 보기<ArrowRight size={15} /></> : view === "library" ? (
                      <>
                        <Plus size={15} />
                        음악 추가하기
                      </>
                    ) : (
                      <>
                        {selectedPlaylist
                          ? "라이브러리에서 곡 고르기"
                          : "라이브러리로 이동"}
                        <ArrowRight size={15} />
                      </>
                    )}
                  </button>
                )}
                <span className="supported-formats">
                  {view === "library" && !baseTracks.length
                    ? "MP3 · FLAC · WAV · M4A · OGG 등"
                    : "YOUR NEXT FAVORITE IS WAITING"}
                </span>
              </div>
            ) : (
              <TrackCollection
                layout={layout}
                results={results}
                currentId={currentId}
                playing={playing}
                selectedTrackIds={selectedTrackIds}
                allVisibleSelected={allVisibleSelected}
                lyricsLoadingId={lyricsLoadingId}
                lyricsRequests={lyricsRequests.current}
                inPlaylist={!!selectedPlaylist}
                startTrack={startTrack}
                toggleTrackSelection={toggleTrackSelection}
                toggleVisibleSelection={toggleVisibleSelection}
                loadTrackLyrics={loadTrackLyrics}
                toggleFavorite={toggleFavorite}
                openPlaylistComposer={openPlaylistComposer}
                removeFromCurrentPlaylist={removeFromCurrentPlaylist}
                setEditing={setEditing}
              />
            )}
            <div className="library-footnote">
              <span>
                <span className="status-dot" />
                음악은 서버로 전송되지 않아요.
              </span>
              <span>좋아하는 음악과 조금 더 가까이.</span>
            </div>
          </section>
          <footer className="page-footer">
            <span>Built around your taste.</span>
            <span>mytunes © {new Date().getFullYear()}</span>
          </footer>
        </main>
      </div>
      {lyricsOpen && (
        <LyricsPanel
          track={current}
          audio={audioRef.current}
          loading={
            !!current &&
            (lyricsLoadingId === current.id ||
              lyricsRequests.current.has(current.id))
          }
          onClose={() => setLyricsOpen(false)}
          onRetry={() => {
            if (current) void loadTrackLyrics(current);
          }}
          onSeek={playback.seekTo}
        />
      )}
      {queueOpen && (
        <QueuePanel
          queue={queue}
          tracksById={tracksById}
          currentId={currentId}
          playing={playing}
          onClose={() => setQueueOpen(false)}
          onPlay={startTrack}
        />
      )}
      <Player
        playback={playback}
        current={current}
        theme={theme}
        hasResults={results.some(track => !track.hidden)}
        lyricsOpen={lyricsOpen}
        queueOpen={queueOpen}
        onFavorite={(track) => void toggleFavorite(track)}
        setLyricsOpen={setLyricsOpen}
        setQueueOpen={setQueueOpen}
      />
      {sharedHash && <Suspense fallback={null}><SharedLinksDialog key={sharedHash} hash={sharedHash} existing={tracks} ready={ready} importing={!!busy} onImport={importer.importSharedLinks} close={closeShared} /></Suspense>}
      <AppearanceDialog open={modal === "theme"} theme={theme} selectTheme={selectTheme}
        typography={typography} selectTypography={selectTypography} closeModal={closeModal} />
      {modal === "export-links" && <Suspense fallback={null}><ExportLinksDialog tracks={tracks} playlists={playlists} results={results} selectedIds={selectedTrackIds} close={closeModal} /></Suspense>}
      <AddMusicDialog open={modal === "add"} importer={importer} initialTab={addTab}
        onChooseFile={() => fileRef.current?.click()} closeModal={closeModal} />
      <BulkTagsDialog open={modal === "tags"} selectedTracks={selectedTracks} tagSuggestions={tagSuggestions}
        updateTags={library.updateTags} notify={notify} closeModal={closeModal} />
      <PlaylistRenameDialog open={modal === "rename-playlist"} manager={playlistManager} closeModal={closeModal} />
      <PlaylistComposerDialog open={modal === "playlist"} manager={playlistManager}
        playlists={playlists} tracksById={tracksById} closeModal={closeModal} />
      <AboutDialog open={modal === "about"} closeModal={closeModal} />
      {deleteTargets && <Suspense fallback={null}><DeleteTracksDialog tracks={deleteTargets} deleting={deleting} error={deletionError} onConfirm={() => void removeLibraryTracks(deleteTargets)} close={() => { if (!deletionBusy.current) setDeleteTargets(null); }} /></Suspense>}
      {editing && (
        <Suspense fallback={null}><TrackDetailsDialog
          key={editing.id}
          inactive={!!deleteTargets}
          track={tracksById.get(editing.id) ?? editing}
          tagSuggestions={tagSuggestions}
          lyricsLoading={lyricsLoadingId === editing.id || lyricsRequests.current.has(editing.id)}
          historySaving={historySaving}
          close={closeEdit}
          notify={notify}
          onSave={(id, patch) => library.patchTrack(id, patch)}
          onCheckLyrics={loadTrackLyrics}
          onCreateSegments={library.addYouTubeSegments}
          onSaveSegmentPlan={library.saveYouTubeSegmentPlan}
          onSetHidden={(id, hidden) => library.setTracksHidden([id], hidden)}
          onResetPlayCount={(id) => manageListeningHistory("reset", [id])}
          onAddToPlaylist={(id) => openPlaylistComposer([id])}
          onRemove={removeTrack}
        /></Suspense>
      )}
      {dragging && (
        <div
          className="drop-overlay"
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDragging(false);
          }}
          onDrop={onDrop}
        >
          <div>
            <Upload size={42} />
            <h2>이곳에 음악을 놓아 주세요</h2>
            <p>새로운 취향을 라이브러리에 더해요.</p>
          </div>
        </div>
      )}
      {toast && (
        <div role="status" className="toast">
          <span className="toast-icon">
            <Check size={15} />
          </span>
          <span>{toast}</span>
          <IconButton label="알림 닫기" onClick={() => setToast("")}>
            <X size={16} />
          </IconButton>
        </div>
      )}
    </div>
  );
}
