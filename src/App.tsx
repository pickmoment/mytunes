import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import {
  Activity,
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Headphones,
  LayoutGrid,
  ListMusic,
  LoaderCircle,
  Menu,
  Music2,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
  ListPlus,
  Pencil,
  Tag,
  Minus,
} from "lucide-react";
import type {
  Filters,
  Playlist,
  Sort,
  Track,
} from "./types";
import {
  emptyFilters,
  filterTracks,
  totalTime,
} from "./library";
import { useLibrary } from "./useLibrary";
import { useLibraryImport } from "./useLibraryImport";
import { themes } from "./theme";
import { useTheme } from "./useTheme";
import { useTypography } from "./typography";
import SortMenu from "./SortMenu";
import { usePlaylistManager } from "./usePlaylistManager";
import LyricsPanel from "./LyricsPanel";
import { LYRICS_VERSION } from "./lyrics";
import { normalizeTags, tagKey } from "./tags";
import { IconButton } from "./ui";
import Player from "./Player";
import TrackCollection from "./TrackCollection";
import QueuePanel from "./QueuePanel";
import Sidebar from "./Sidebar";
import { usePlayback } from "./usePlayback";
import { getRecentTracks } from "./listening-history";
import TrackDetailsDialog from "./TrackDetailsDialog";
import AppearanceDialog from "./AppearanceDialog";
import PlaylistComposerDialog from "./PlaylistComposerDialog";
import PlaylistRenameDialog from "./PlaylistRenameDialog";
import AddMusicDialog from "./AddMusicDialog";
import AboutDialog from "./AboutDialog";
import BulkTagsDialog from "./BulkTagsDialog";

type View = string;

type Modal =
  "add" | "playlist" | "about" | "theme" | "rename-playlist" | "tags" | null;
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
  const [view, setView] = useState<View>("library");
  const [filters, setFilters] = useState<Filters>({ ...emptyFilters });
  const [sort, setSort] = useState<Sort>("added");
  const [showFilters, setShowFilters] = useState(false);
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [addTab, setAddTab] = useState<"file" | "url">("file");
  const [modal, setModal] = useState<Modal>(null);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<Track | null>(null);
  const keyboardActions = useRef({
    toggle: () => {},
    seek: (_delta: number) => {},
    skip: (_direction: number) => {},
  });
  const [queueOpen, setQueueOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const selectedIds = useMemo(() => new Set(selectedTrackIds), [selectedTrackIds]);
  const selectedPlaylist = playlists.find((p) => p.id === view);
  const recentTracks = useMemo(() => getRecentTracks(tracks), [tracks]);
  const baseTracks = useMemo(
    () =>
      view === "recent"
        ? recentTracks
        : view === "favorites"
          ? tracks.filter((t) => t.favorite)
          : selectedPlaylist
            ? selectedPlaylist.trackIds
                .map((id) => tracksById.get(id))
                .filter((t): t is Track => !!t)
            : tracks,
    [tracks, tracksById, view, selectedPlaylist, recentTracks],
  );
  const results = useMemo(
    () => filterTracks(baseTracks, filters, sort),
    [baseTracks, filters, sort],
  );
  const availableTags = useMemo(
    () =>
      normalizeTags([
        ...baseTracks.flatMap((track) => track.tags ?? []),
        ...filters.tags,
      ]).sort((a, b) => a.localeCompare(b, "ko")),
    [baseTracks, filters.tags],
  );
  const tagSuggestions = useMemo(
    () => normalizeTags(tracks.flatMap((track) => track.tags ?? [])),
    [tracks],
  );
  const selectedTracks = tracks.filter((t) => selectedIds.has(t.id));
  const allVisibleSelected =
    results.length > 0 && results.every((t) => selectedIds.has(t.id));
  const activeFilters = [
    filters.genre,
    filters.source,
    filters.minBpm || filters.maxBpm,
    filters.unknownBpm,
    filters.tags.length,
  ].filter(Boolean).length;
  const title =
    view === "recent"
      ? "최근 재생"
      : view === "favorites"
        ? "좋아하는 음악"
        : selectedPlaylist?.name || "모든 음악";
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
  keyboardActions.current = {
    toggle: togglePlayback,
    seek: seekBy,
    skip: next,
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active?.isContentEditable ||
        active?.closest(
          'input,textarea,select,[contenteditable="true"],[role="textbox"],[role="dialog"],[role="listbox"],[role="menu"]',
        ) ||
        document.querySelector('[role="dialog"][aria-modal="true"]')
      )
        return;
      if (event.metaKey || event.ctrlKey) {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          if (!event.repeat)
            keyboardActions.current.skip(event.key === "ArrowLeft" ? -1 : 1);
        }
        return;
      }
      if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) keyboardActions.current.toggle();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        keyboardActions.current.seek(event.key === "ArrowLeft" ? -5 : 5);
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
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

  async function removeTrack(track: Track) {
    if (
      !window.confirm(
        `“${track.title}”을 라이브러리에서 삭제할까요? 원본 파일은 삭제되지 않습니다.`,
      )
    )
      return;
    try {
      await library.deleteTrack(track.id);
      playback.removeFromQueue(track.id);
      setEditing(null);
      notify("라이브러리에서 삭제했어요.");
    } catch {
      notify("삭제하지 못했습니다. 다시 시도해 주세요.");
    }
  }
  function toggleTrackSelection(id: string) {
    setSelectedTrackIds((old) =>
      old.includes(id) ? old.filter((value) => value !== id) : [...old, id],
    );
  }
  function toggleVisibleSelection() {
    const visible = new Set(results.map((t) => t.id));
    setSelectedTrackIds((old) =>
      allVisibleSelected
        ? old.filter((id) => !visible.has(id))
        : [...new Set([...old, ...visible])],
    );
  }
  function chooseSongsForPlaylist() {
    if (!selectedPlaylist) return;
    const id = selectedPlaylist.id;
    changeView("library");
    setPlaylistTargetHint(id);
    searchRef.current?.focus();
  }
  function changeView(nextView: View) {
    setView(nextView);
    setSort(nextView === "recent" ? "played" : "added");
    setFilters({ ...emptyFilters });
    setSidebarOpen(false);
    setSelectedTrackIds([]);
    setPlaylistTargetHint(undefined);
  }
  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((old) => ({ ...old, [key]: value }));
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
          <div className="page-heading">
            <div>
              <div className="eyebrow">THE SOUND OF YOU</div>
              <h1>
                내 음악, 나만의 흐름<span>.</span>
              </h1>
              <p>흩어져 있던 음악을 한곳에. 오늘의 무드로 이어 보세요.</p>
            </div>
            <button
              className="primary add-main"
              onClick={() => {
                setAddTab("file");
                setModal("add");
              }}
              disabled={!!busy || !ready}
            >
              <Plus size={18} />
              음악 추가
            </button>
          </div>
          <section className="hero" aria-label="나만의 음악 라이브러리">
            <div className="hero-content">
              <span className="hero-tag">
                <span /> MADE FOR YOUR OWN RHYTHM
              </span>
              <h2>
                좋은 음악은,
                <br />
                당신의 취향에서 시작되니까.
              </h2>
              <p>
                파일도 링크도 자유롭게 모으고,
                <br className="hero-break" /> BPM과 무드로 새로운 연결을
                발견하세요.
              </p>
              <div className="hero-actions">
                <button
                  className="hero-button"
                  onClick={() => {
                    setAddTab("file");
                    setModal("add");
                  }}
                  disabled={!!busy || !ready}
                >
                  <FolderOpen size={17} />내 음악 가져오기
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
            <div className="hero-art" aria-hidden="true">
              <div className="art-orbit orbit-one" />
              <div className="art-orbit orbit-two" />
              <span className="art-star star-one">✦</span>
              <span className="art-star star-two">+</span>
              <div className="vinyl-sleeve">
                <div className="sleeve-type">
                  IN YOUR
                  <br />
                  OWN
                  <br />
                  <i>rhythm.</i>
                </div>
                <span className="sleeve-small">MYTUNES SELECTS · VOL. 01</span>
              </div>
              <div className="vinyl">
                <div className="vinyl-grooves" />
                <div className="vinyl-center">
                  <AudioLines size={29} />
                  <span>mytunes</span>
                  <i />
                </div>
              </div>
              <div className="art-caption">
                <span className="art-caption-line" />A LITTLE MORE YOU.
              </div>
            </div>
          </section>
          <section className="stats" aria-label="라이브러리 요약">
            <div className="stat">
              <span className="stat-icon">
                <Music2 size={19} />
              </span>
              <div>
                <span>내 라이브러리</span>
                <strong>
                  {tracks.length}
                  <small>곡</small>
                </strong>
              </div>
              <span className="stat-detail">나의 음악 컬렉션</span>
            </div>
            <div className="stat">
              <span className="stat-icon">
                <Activity size={19} />
              </span>
              <div>
                <span>BPM 분석</span>
                <strong>
                  {tracks.filter((t) => !!t.bpm).length}
                  <small>곡</small>
                </strong>
              </div>
              <span className="stat-detail">리듬으로 발견하기</span>
            </div>
            <div className="stat">
              <span className="stat-icon">
                <ListMusic size={19} />
              </span>
              <div>
                <span>플레이리스트</span>
                <strong>
                  {playlists.length}
                  <small>개</small>
                </strong>
              </div>
              <span className="stat-detail">취향을 담은 흐름</span>
            </div>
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
            <div className="library-toolbar">
              <div className="search-box">
                <Search size={18} />
                <input
                  ref={searchRef}
                  type="search"
                  aria-label="음악 검색"
                  placeholder="곡, 아티스트, 앨범, 장르 검색"
                  value={filters.query}
                  onChange={(e) => updateFilter("query", e.target.value)}
                />
                <kbd>⌘ K</kbd>
              </div>
              <button
                className={`secondary filter-button ${showFilters || activeFilters ? "is-active" : ""}`}
                onClick={() => setShowFilters((v) => !v)}
                aria-expanded={showFilters}
              >
                <SlidersHorizontal size={16} />
                필터
                {activeFilters > 0 && (
                  <span className="filter-count">{activeFilters}</span>
                )}
              </button>
              <SortMenu value={sort} onChange={setSort} />
            </div>
            {showFilters && (
              <div className="filter-panel">
                <label>
                  장르
                  <select
                    value={filters.genre}
                    onChange={(e) => updateFilter("genre", e.target.value)}
                  >
                    <option value="">모든 장르</option>
                    {[
                      ...new Set(
                        baseTracks.map((t) => t.genre).filter(Boolean),
                      ),
                    ]
                      .sort()
                      .map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                  </select>
                </label>
                <label>
                  음악 소스
                  <select
                    value={filters.source}
                    onChange={(e) => updateFilter("source", e.target.value)}
                  >
                    <option value="">모든 소스</option>
                    <option value="local">로컬 파일</option>
                    <option value="url">음악 링크</option>
                  </select>
                </label>
                <fieldset className="bpm-filter">
                  <legend>BPM 범위</legend>
                  <div>
                    <input
                      aria-label="최소 BPM"
                      type="number"
                      min="1"
                      max="999"
                      placeholder="최소"
                      value={filters.minBpm}
                      onChange={(e) => updateFilter("minBpm", e.target.value)}
                    />
                    <span>—</span>
                    <input
                      aria-label="최대 BPM"
                      type="number"
                      min="1"
                      max="999"
                      placeholder="최대"
                      value={filters.maxBpm}
                      onChange={(e) => updateFilter("maxBpm", e.target.value)}
                    />
                  </div>
                </fieldset>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={filters.unknownBpm}
                    onChange={(e) =>
                      updateFilter("unknownBpm", e.target.checked)
                    }
                  />
                  BPM 미확인만
                </label>
                <button
                  className="text-button"
                  onClick={() =>
                    setFilters({ ...emptyFilters, query: filters.query })
                  }
                >
                  초기화
                </button>
                <fieldset className="tag-filter">
                  <legend>내 태그</legend>
                  {availableTags.length ? (
                    <div>
                      {availableTags.map((tag) => (
                        <button
                          type="button"
                          key={tagKey(tag)}
                          aria-pressed={filters.tags.some(
                            (value) => tagKey(value) === tagKey(tag),
                          )}
                          onClick={() =>
                            updateFilter(
                              "tags",
                              filters.tags.some(
                                (value) => tagKey(value) === tagKey(tag),
                              )
                                ? filters.tags.filter(
                                    (value) => tagKey(value) !== tagKey(tag),
                                  )
                                : [...filters.tags, tag],
                            )
                          }
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p>곡 정보에서 태그를 추가해 보세요.</p>
                  )}
                  <small>여러 개를 고르면 모두 포함하는 음악을 찾아요.</small>
                </fieldset>
                {filters.minBpm &&
                  filters.maxBpm &&
                  Number(filters.minBpm) > Number(filters.maxBpm) && (
                    <p className="filter-error">
                      최소 BPM은 최대 BPM보다 작아야 해요.
                    </p>
                  )}
              </div>
            )}
            <div className="result-toolbar">
              <div className="result-actions">
                <button
                  className="play-all"
                  disabled={!results.length}
                  onClick={() => playResults()}
                >
                  <Play size={13} fill="currentColor" />
                  전체 재생
                </button>
                <IconButton
                  label="검색 결과 셔플 재생"
                  disabled={!results.length}
                  onClick={() => playResults(true)}
                >
                  <Shuffle size={16} />
                </IconButton>
                <span className="toolbar-divider" />
                <button
                  className="save-playlist"
                  disabled={!results.length && !selectedTracks.length}
                  aria-label={
                    selectedTracks.length
                      ? `선택한 ${selectedTracks.length}곡을 플레이리스트에 추가`
                      : "검색 결과를 플레이리스트에 추가"
                  }
                  onClick={() =>
                    openPlaylistComposer(
                      (selectedTracks.length ? selectedTracks : results).map(
                        (t) => t.id,
                      ),
                    )
                  }
                >
                  <ListPlus size={15} />
                  <span>
                    {selectedTracks.length
                      ? `선택한 ${selectedTracks.length}곡 담기`
                      : "플레이리스트에 추가"}
                  </span>
                </button>
              </div>
              <span className="result-summary">
                {results.length}곡<span>·</span>
                {totalTime(results)}
              </span>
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
            {(selectedTracks.length > 0 ||
              (layout === "grid" && results.length > 0)) && (
              <div className="selection-toolbar" aria-label="음악 선택 작업">
                {layout === "grid" && (
                  <label className="select-visible">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleVisibleSelection}
                      aria-label="현재 결과 전체 선택"
                    />
                    전체 선택
                  </label>
                )}
                {selectedTracks.length > 0 && (
                  <>
                    <strong>{selectedTracks.length}곡 선택</strong>
                    {selectedTracks.some(
                      (t) => !results.some((r) => r.id === t.id),
                    ) && (
                      <span className="hidden-selection-note">
                        다른 검색 결과의 선택 포함
                      </span>
                    )}
                    <button
                      onClick={() =>
                        openPlaylistComposer(selectedTracks.map((t) => t.id))
                      }
                    >
                      <ListPlus size={15} />
                      플레이리스트에 추가
                    </button>
                    {selectedPlaylist && (
                      <button
                        onClick={() =>
                          void removeFromCurrentPlaylist(
                            selectedTracks.map((t) => t.id),
                          )
                        }
                      >
                        <Minus size={14} />이 목록에서 빼기
                      </button>
                    )}
                    {view === "recent" && (
                      <button
                        disabled={historySaving}
                        onClick={() =>
                          void manageListeningHistory(
                            "remove",
                            selectedTracks.map((track) => track.id),
                          )
                        }
                      >
                        <Minus size={14} />
                        최근 재생에서 제거
                      </button>
                    )}
                    <button
                      disabled={historySaving}
                      onClick={() =>
                        void manageListeningHistory(
                          "reset",
                          selectedTracks.map((track) => track.id),
                        )
                      }
                    >
                      <RefreshCw size={14} />
                      재생횟수 초기화
                    </button>
                    <button
                      onClick={() => {
                        setModal("tags");
                      }}
                    >
                      <Tag size={14} />
                      태그 편집
                    </button>
                    <button
                      className="clear-selection"
                      onClick={() => setSelectedTrackIds([])}
                    >
                      선택 해제
                    </button>
                  </>
                )}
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
                  {baseTracks.length
                    ? "아직 이 조합의 음악이 없어요"
                    : view === "recent"
                      ? "아직 재생한 음악이 없어요"
                      : view === "favorites"
                        ? "마음에 드는 음악을 모아 보세요"
                        : selectedPlaylist
                          ? "아직 음악이 없는 플레이리스트예요"
                          : "첫 번째 음악을 만나 볼까요?"}
                </h3>
                <p>
                  {baseTracks.length
                    ? "검색어나 필터를 조금 바꿔 보세요."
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
                    onClick={() => setFilters({ ...emptyFilters })}
                  >
                    <X size={15} />
                    검색 · 필터 초기화
                  </button>
                ) : (
                  <button
                    className="empty-add"
                    onClick={() => {
                      if (selectedPlaylist) chooseSongsForPlaylist();
                      else if (view !== "library") changeView("library");
                      else setModal("add");
                    }}
                  >
                    {view === "library" ? (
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
        hasResults={results.length > 0}
        lyricsOpen={lyricsOpen}
        queueOpen={queueOpen}
        onFavorite={(track) => void toggleFavorite(track)}
        setLyricsOpen={setLyricsOpen}
        setQueueOpen={setQueueOpen}
      />
      <AppearanceDialog open={modal === "theme"} theme={theme} selectTheme={selectTheme}
        typography={typography} selectTypography={selectTypography} closeModal={closeModal} />
      <AddMusicDialog open={modal === "add"} importer={importer} initialTab={addTab}
        onChooseFile={() => fileRef.current?.click()} closeModal={closeModal} />
      <BulkTagsDialog open={modal === "tags"} selectedTracks={selectedTracks} tagSuggestions={tagSuggestions}
        updateTags={library.updateTags} notify={notify} closeModal={closeModal} />
      <PlaylistRenameDialog open={modal === "rename-playlist"} manager={playlistManager} closeModal={closeModal} />
      <PlaylistComposerDialog open={modal === "playlist"} manager={playlistManager}
        playlists={playlists} tracksById={tracksById} closeModal={closeModal} />
      <AboutDialog open={modal === "about"} closeModal={closeModal} />
      {editing && (
        <TrackDetailsDialog
          key={editing.id}
          track={tracksById.get(editing.id) ?? editing}
          tagSuggestions={tagSuggestions}
          lyricsLoading={lyricsLoadingId === editing.id || lyricsRequests.current.has(editing.id)}
          historySaving={historySaving}
          close={closeEdit}
          notify={notify}
          onSave={(id, patch) => library.patchTrack(id, patch)}
          onCheckLyrics={loadTrackLyrics}
          onResetPlayCount={(id) => manageListeningHistory("reset", [id])}
          onAddToPlaylist={(id) => openPlaylistComposer([id])}
          onRemove={removeTrack}
        />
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
