import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ChangeEvent,
  DragEvent,
  FormEvent,
  ReactNode,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  Activity,
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  ChevronRight,
  Disc3,
  Ellipsis,
  ExternalLink,
  FileAudio,
  FolderOpen,
  Headphones,
  Heart,
  History,
  Info,
  LayoutGrid,
  Library,
  Link2,
  ListMusic,
  LoaderCircle,
  Menu,
  Music2,
  Palette,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  RefreshCw,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  Type,
  ListPlus,
  Pencil,
  GripVertical,
  Tag,
  Minus,
} from "lucide-react";
import type { Filters, InitialTrackInfo, Playlist, Sort, Track } from "./types";
import {
  emptyFilters,
  filterTracks,
  formatTime,
  isAudioFile,
  totalTime,
  getPlayCount,
} from "./library";
import {
  analyzeAudio,
  fetchAudio,
  readEmbeddedLyrics,
  readTrack,
  readInitialTrackInfo,
} from "./audio";
import { storage } from "./storage";
import { clearInvalidBpm, needsBpmRepair } from "./bpm-policy";
import { pantoneSources, themes } from "./theme";
import { useTheme } from "./useTheme";
import { typographyStyles, useTypography } from "./typography";
import SortMenu from "./SortMenu";
import { movePlaylist } from "./playlists";
import LyricsPanel from "./LyricsPanel";
import { LYRICS_VERSION } from "./lyrics";
import TrackAnnotations from "./TrackAnnotations";
import LyricsIcon from "./LyricsIcon";
import PlayerWaveform from "./PlayerWaveform";
import PlaybackSpeed from "./PlaybackSpeed";
import { normalizeTags, tagKey } from "./tags";
import { useCoverColors } from "./useCoverColors";
import { restoreTrackInfo } from "./track-info";
import { getRecentTracks, mergePlayCounts } from "./listening-history";
import TagInput from "./TagInput";

type View = "library" | "favorites" | string;
type Modal =
  "add" | "playlist" | "about" | "theme" | "rename-playlist" | "tags" | null;
type SegmentLoop = { trackId: string; start: number; end: number };
type PlaylistDrag = {
  id: string;
  targetId: string;
  after: boolean;
  pointerId: number;
  startY: number;
  moved: boolean;
};
const palette = ["moss", "rose", "sand", "blue", "violet", "copper"];
const colorFor = (id: string) =>
  palette[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % palette.length];
function Cover({
  track,
  className = "",
}: {
  track?: Track;
  className?: string;
}) {
  return (
    <div
      className={`cover ${track ? colorFor(track.id) : "moss"} ${className}`}
    >
      {track?.artwork ? (
        <img src={track.artwork} alt={`${track.album || track.title} 커버`} />
      ) : (
        <>
          <div className="cover-orbit" />
          <Disc3 aria-hidden="true" />
        </>
      )}
    </div>
  );
}
function IconButton({
  children,
  label,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`icon-button ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
function Dialog({
  title,
  eyebrow,
  children,
  close,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const elements = () =>
      [
        ...(ref.current?.querySelectorAll<HTMLElement>(
          "button, input, select, textarea, a[href]",
        ) ?? []),
      ].filter((e) => !e.hasAttribute("disabled"));
    elements()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        const all = elements();
        if (e.shiftKey && document.activeElement === all[0]) {
          e.preventDefault();
          all.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === all.at(-1)) {
          e.preventDefault();
          all[0]?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus();
    };
  }, [close]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="dialog"
      >
        <IconButton label="닫기" className="dialog-close" onClick={close}>
          <X size={20} />
        </IconButton>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export default function App() {
  const { typography, selectTypography } = useTypography();
  const [typographyStorageError, setTypographyStorageError] = useState(false);
  const [appearanceTab, setAppearanceTab] = useState<"color" | "font">("color");
  const { theme, selectTheme } = useTheme();
  const currentTheme = themes.find((t) => t.id === theme)!;
  const pantoneSource = pantoneSources[theme];
  const [themeStorageError, setThemeStorageError] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const [playlistDrag, setPlaylistDrag] = useState<PlaylistDrag | null>(null);
  const playlistDragRef = useRef<PlaylistDrag | null>(null);
  const playlistNavRef = useRef<HTMLDivElement>(null);
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string>();
  const [renameValue, setRenameValue] = useState("");
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>("library");
  const [filters, setFilters] = useState<Filters>({ ...emptyFilters });
  const [sort, setSort] = useState<Sort>("added");
  const [showFilters, setShowFilters] = useState(false);
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [modal, setModal] = useState<Modal>(null);
  const [addTab, setAddTab] = useState<"file" | "url">("file");
  const [urlInput, setUrlInput] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [urlError, setUrlError] = useState("");
  const [playlistName, setPlaylistName] = useState("");
  const [playlistMode, setPlaylistMode] = useState<"existing" | "new">("new");
  const [playlistCandidateIds, setPlaylistCandidateIds] = useState<string[]>(
    [],
  );
  const [playlistIncludeTracks, setPlaylistIncludeTracks] = useState(true);
  const [playlistDestinations, setPlaylistDestinations] = useState<string[]>(
    [],
  );
  const [playlistSaving, setPlaylistSaving] = useState(false);
  const playlistWriteBusy = useRef(false);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [historySaving, setHistorySaving] = useState(false);
  const historyWriteBusy = useRef(false);
  const [playlistTargetHint, setPlaylistTargetHint] = useState<string>();
  const [busy, setBusy] = useState("");
  const busyRef = useRef(false);
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState<Track | null>(null);
  const [resettingTrackId, setResettingTrackId] = useState<string>();
  const [resetMetadataDraft, setResetMetadataDraft] = useState<{
    id: string;
    info: InitialTrackInfo;
  } | null>(null);
  const [editRevision, setEditRevision] = useState(0);
  const editSession = useRef(0);
  useEffect(() => {
    editSession.current++;
    setResetMetadataDraft(null);
  }, [editing?.id]);
  const [queue, setQueue] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [sleepDeadline, setSleepDeadline] = useState<number | null>(null);
  const [sleepSeconds, setSleepSeconds] = useState(0);
  const sleepPausedRef = useRef(false);
  const [segmentLoop, setSegmentLoop] = useState<SegmentLoop | null>(null);
  const segmentLoopRef = useRef(segmentLoop);
  segmentLoopRef.current = segmentLoop;
  const [tagDraft, setTagDraft] = useState("");
  const [tagAction, setTagAction] = useState<"add" | "remove">("add");
  const [tagSaving, setTagSaving] = useState(false);
  const tagWriteBusy = useRef(false);
  const keyboardActions = useRef({
    toggle: () => {},
    seek: (_delta: number) => {},
    skip: (_direction: number) => {},
  });
  keyboardActions.current = {
    toggle: togglePlayback,
    seek: seekBy,
    skip: next,
  };
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<0 | 1 | 2>(0);
  const [queueOpen, setQueueOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyricsLoadingId, setLyricsLoadingId] = useState<string>();
  const lyricsRequests = useRef(new Set<string>());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [storageUsage, setStorageUsage] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const playRequest = useRef(0);
  const playbackCounted = useRef(false);
  const previousUrl = useRef<string | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const getAudioElement = useCallback(() => audioRef.current, []);
  const current = tracks.find((t) => t.id === currentId);
  const coverColors = useCoverColors(current, theme);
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
                .map((id) => tracks.find((t) => t.id === id))
                .filter((t): t is Track => !!t)
            : tracks,
    [tracks, view, selectedPlaylist, recentTracks],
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
  const selectedTracks = tracks.filter((t) => selectedTrackIds.includes(t.id));
  const playlistCandidates = playlistCandidateIds
    .map((id) => tracks.find((t) => t.id === id))
    .filter((t): t is Track => !!t);
  const allVisibleSelected =
    results.length > 0 && results.every((t) => selectedTrackIds.includes(t.id));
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
  const notify = useCallback((message: string) => setToast(message), []);

  useEffect(() => {
    let cancelled = false;
    async function restoreLibrary() {
      try {
        const [saved, lists] = await Promise.all([
          storage.tracks(),
          storage.playlists(),
        ]);
        if (cancelled) return;
        const repairs = saved.filter(needsBpmRepair).map(clearInvalidBpm);
        const restored: Track[] = saved.map((t) =>
          needsBpmRepair(t)
            ? clearInvalidBpm(t)
            : t.analysis === "pending"
              ? {
                  ...t,
                  analysis: "unavailable",
                  note: "중단된 분석입니다. 트랙 정보에서 BPM을 입력할 수 있어요.",
                }
              : t,
        );
        tracksRef.current = restored;
        setTracks(restored);
        setPlaylists(lists);
        setReady(true);
        if (!repairs.length) return;
        busyRef.current = true;
        for (let i = 0; i < repairs.length; i++) {
          if (cancelled) return;
          const track = tracksRef.current.find((t) => t.id === repairs[i].id);
          if (!track) continue;
          setBusy(
            `${i + 1}/${repairs.length} · ${track.title} BPM 다시 분석 중`,
          );
          // Persist the cleared value even if fetching or decoding later fails.
          await storage.saveTrack(track);
          try {
            const blob =
              track.blob ||
              (track.url ? await fetchAudio(track.url) : undefined);
            if (!blob) throw new Error("음악 파일을 찾지 못했습니다.");
            await finishAnalysis(track, blob);
          } catch {
            const latest = tracksRef.current.find((t) => t.id === track.id);
            if (latest)
              await saveTrack({
                ...latest,
                analysis: "unavailable",
                bpmRepairPending: false,
                note: "비정상 BPM 값을 제외했습니다. 음악에 접근할 수 없어 분석하지 못했어요. 파일을 다시 추가하거나 BPM을 직접 입력해 주세요.",
              });
          }
        }
        if (!cancelled)
          notify(
            `비정상 BPM ${repairs.length}곡을 다시 확인했어요. 분석하지 못한 곡은 미확인으로 표시합니다.`,
          );
      } catch {
        if (!cancelled)
          notify(
            "로컬 저장소를 열지 못했습니다. 브라우저의 저장소 권한을 확인하고 새로고침해 주세요.",
          );
      } finally {
        if (!cancelled) {
          setReady(true);
          busyRef.current = false;
          setBusy("");
        }
      }
    }
    void restoreLibrary();
    navigator.storage?.persist?.().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [notify]);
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
    if (audioRef.current) {
      audioRef.current.volume = volume;
      audioRef.current.muted = muted;
    }
  }, [volume, muted]);
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.defaultPlaybackRate = playbackRate;
      audio.playbackRate = playbackRate;
      audio.preservesPitch = true;
    }
  }, [playbackRate]);
  useEffect(
    () => () => {
      if (previousUrl.current?.startsWith("blob:"))
        URL.revokeObjectURL(previousUrl.current);
    },
    [],
  );
  useEffect(() => {
    if (modal === "about")
      navigator.storage
        ?.estimate()
        .then((s) =>
          setStorageUsage(
            `${((s.usage || 0) / 1024 / 1024).toFixed(1)} MB 사용 중`,
          ),
        );
  }, [modal]);
  useEffect(() => {
    const track = tracksRef.current.find((item) => item.id === currentId);
    if (
      lyricsOpen &&
      track &&
      (!track.lyricsStatus || track.lyricsVersion !== LYRICS_VERSION)
    )
      void loadTrackLyrics(track);
  }, [lyricsOpen, currentId]);

  useEffect(() => {
    if (!sleepDeadline) return;
    let fired = false;
    const tick = () => {
      if (fired) return;
      const remaining = Math.max(
        0,
        Math.ceil((sleepDeadline - Date.now()) / 1000),
      );
      setSleepSeconds(remaining);
      if (!remaining) {
        fired = true;
        sleepPausedRef.current = true;
        audioRef.current?.pause();
        setSleepDeadline(null);
        notify("슬립 타이머가 끝나 음악을 일시정지했어요.");
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [sleepDeadline, notify]);
  useEffect(() => {
    if (!playing || !segmentLoop) return;
    let frame = 0;
    const monitor = () => {
      const audio = audioRef.current;
      if (
        audio &&
        audio.dataset.trackId === segmentLoop.trackId &&
        audio.readyState >= 1 &&
        (audio.currentTime >= segmentLoop.end ||
          audio.currentTime < segmentLoop.start - 0.03)
      ) {
        audio.currentTime = segmentLoop.start;
        setPosition(segmentLoop.start);
      }
      frame = requestAnimationFrame(monitor);
    };
    frame = requestAnimationFrame(monitor);
    return () => cancelAnimationFrame(frame);
  }, [playing, segmentLoop]);
  function setSleepTimer(minutes: number | null) {
    sleepPausedRef.current = false;
    setSleepSeconds(minutes ? minutes * 60 : 0);
    setSleepDeadline(minutes ? Date.now() + minutes * 60000 : null);
    notify(
      minutes
        ? `${minutes}분 후 음악을 일시정지합니다.`
        : "슬립 타이머를 해제했어요.",
    );
  }
  function applySegmentLoop(start: number, end: number) {
    const audio = audioRef.current;
    if (
      !currentId ||
      !audio ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      !Number.isFinite(audio.duration) ||
      start < 0 ||
      end - start < 0.25 ||
      end > audio.duration
    ) {
      notify(
        "A와 B는 곡 안의 시점이어야 하고, B는 A보다 최소 0.25초 뒤여야 해요.",
      );
      return;
    }
    const loop = { trackId: currentId, start, end };
    segmentLoopRef.current = loop;
    setSegmentLoop(loop);
    audio.currentTime = start;
    setPosition(start);
    notify("A–B 구간 반복을 설정했어요.");
  }
  function handleEnded() {
    if (sleepPausedRef.current) return;
    const loop = segmentLoopRef.current,
      audio = audioRef.current;
    if (loop && audio && loop.trackId === audio.dataset.trackId) {
      audio.currentTime = loop.start;
      setPosition(loop.start);
      void audio
        .play()
        .catch(() => notify("재생 버튼을 눌러 구간 반복을 이어가세요."));
      return;
    }
    next(1, true);
  }
  async function saveTrack(track: Track) {
    try {
      track = await storage.saveTrack(track);
      const next = tracksRef.current.some((t) => t.id === track.id)
        ? tracksRef.current.map((t) => (t.id === track.id ? track : t))
        : [...tracksRef.current, track];
      tracksRef.current = next;
      setTracks(next);
      return true;
    } catch {
      notify(
        "저장하지 못했습니다. 브라우저 저장 공간이 부족하거나 저장소 접근이 차단되었습니다.",
      );
      return false;
    }
  }
  async function finishAnalysis(track: Track, blob: Blob) {
    let analyzed = { ...clearInvalidBpm(track) };
    try {
      if (!analyzed.bpm) {
        const info = await analyzeAudio(blob);
        analyzed = {
          ...analyzed,
          duration: info.duration,
          bpm: info.bpm,
          bpmSource: info.bpm ? "analysis" : undefined,
          note:
            analyzed.bpmRepairPending && info.bpm
              ? "비정상 BPM 태그 대신 음악 파일을 직접 분석한 추정값입니다."
              : analyzed.note,
        };
      }
      analyzed.analysis = "done";
      if (!analyzed.bpm)
        analyzed.note =
          "일정한 비트를 찾지 못했습니다. BPM을 직접 입력할 수 있어요.";
    } catch (e) {
      analyzed.analysis = "unavailable";
      analyzed.note =
        e instanceof Error && e.message.includes("100MB")
          ? e.message
          : "브라우저에서 분석할 수 없는 형식입니다. 재생과 BPM 직접 입력을 시도해 보세요.";
    }
    const latest = tracksRef.current.find((t) => t.id === track.id);
    if (latest)
      await saveTrack({
        ...latest,
        duration: analyzed.duration || latest.duration,
        initialInfo: latest.initialInfo
          ? {
              ...latest.initialInfo,
              bpm: analyzed.bpm,
              bpmSource: analyzed.bpmSource,
              analysis: analyzed.analysis,
              note: analyzed.note,
            }
          : undefined,
        bpm: latest.bpmSource === "manual" ? latest.bpm : analyzed.bpm,
        bpmSource:
          latest.bpmSource === "manual" ? "manual" : analyzed.bpmSource,
        analysis: analyzed.analysis,
        bpmRepairPending: false,
        note: analyzed.note,
      });
  }
  async function importFiles(files: File[]) {
    if (busyRef.current) {
      notify("현재 추가 작업이 끝날 때까지 잠시 기다려 주세요.");
      return;
    }
    const supported = files.filter(isAudioFile);
    if (!supported.length) {
      notify("MP3, FLAC, WAV, M4A, OGG 등의 음악 파일을 선택해 주세요.");
      return;
    }
    busyRef.current = true;
    setModal(null);
    let added = 0,
      duplicates = 0,
      failed = 0;
    try {
      for (let i = 0; i < supported.length; i++) {
        const file = supported[i];
        setBusy(`${i + 1}/${supported.length} · ${file.name} 분석 중`);
        const track = await readTrack(file, file.name, "local");
        if (
          tracksRef.current.some(
            (t) =>
              t.source === "local" &&
              t.size === track.size &&
              t.title === track.title &&
              t.artist === track.artist,
          )
        ) {
          duplicates++;
          continue;
        }
        if (await saveTrack(track)) {
          added++;
          await finishAnalysis(track, file);
        } else {
          failed++;
        }
      }
      notify(
        `${added}곡을 추가했어요.${duplicates ? ` 중복 ${duplicates}곡은 건너뛰었어요.` : ""}${files.length > supported.length ? " 음악이 아닌 파일은 제외했어요." : ""}${failed ? ` ${failed}곡 저장 실패: 브라우저 저장 공간과 권한을 확인해 주세요.` : ""}`,
      );
    } finally {
      busyRef.current = false;
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  async function importUrl(e: FormEvent) {
    e.preventDefault();
    if (busyRef.current) return;
    let url: URL;
    try {
      url = new URL(urlInput.trim());
      if (!["https:", "http:"].includes(url.protocol)) throw new Error();
    } catch {
      setUrlError(
        "http:// 또는 https://로 시작하는 음악 파일 주소를 입력해 주세요.",
      );
      return;
    }
    if (tracks.some((t) => t.url === url.href)) {
      setUrlError("이미 라이브러리에 추가한 링크입니다.");
      return;
    }
    if (
      /(^|\.)(youtube\.com|youtu\.be|spotify\.com|soundcloud\.com)$/.test(
        url.hostname,
      )
    ) {
      setUrlError(
        "서비스 페이지가 아닌 MP3, WAV 등의 직접 음악 파일 주소가 필요해요.",
      );
      return;
    }
    busyRef.current = true;
    setBusy("음악 링크를 확인하고 있어요");
    setUrlError("");
    let name = "링크 음악";
    try {
      name = decodeURIComponent(
        url.pathname.split("/").filter(Boolean).pop() || name,
      );
    } catch {
      /* Keep the encoded name. */
    }
    try {
      let blob: Blob | undefined;
      let track: Track;
      try {
        blob = await fetchAudio(url.href);
        track = await readTrack(blob, name, "url", url.href);
      } catch (error) {
        if (error instanceof Error && error.message.includes("웹 페이지")) {
          setUrlError(error.message);
          return;
        }
        track = {
          id: crypto.randomUUID(),
          title: urlTitle.trim() || name.replace(/\.[^.]+$/, ""),
          artist: "알 수 없는 아티스트",
          album: "",
          genre: "",
          duration: 0,
          source: "url",
          url: url.href,
          format: "LINK",
          size: 0,
          favorite: false,
          addedAt: Date.now(),
          analysis: "unavailable",
          note: "CORS 정책 또는 서버 응답으로 태그와 BPM을 읽지 못했습니다. 직접 재생을 시도하거나 정보를 편집해 주세요.",
        };
      }
      if (urlTitle.trim()) track.title = urlTitle.trim();
      if (await saveTrack(track)) {
        setModal(null);
        setUrlInput("");
        setUrlTitle("");
        if (blob) {
          setBusy("음악의 BPM을 분석하고 있어요");
          await finishAnalysis(track, blob);
        }
        notify(
          blob
            ? "음악 링크를 추가했어요."
            : "링크를 저장했어요. 서버 정책에 따라 재생이 제한될 수 있어요.",
        );
      }
    } finally {
      setBusy("");
      busyRef.current = false;
    }
  }
  async function startTrack(id: string, ids?: string[]) {
    const track = tracksRef.current.find((t) => t.id === id),
      audio = audioRef.current;
    if (!track || !audio) return;
    sleepPausedRef.current = false;
    if (id !== currentId) {
      segmentLoopRef.current = null;
      setSegmentLoop(null);
    }
    if (ids) setQueue(ids);
    if (id === currentId && audio.src) {
      if (audio.ended) playbackCounted.current = false;
      try {
        await audio.play();
      } catch {
        notify("재생하지 못했습니다. 음악 파일 형식이나 링크를 확인해 주세요.");
      }
      return;
    }
    const requestId = ++playRequest.current;
    audio.pause();
    const source = track.blob ? URL.createObjectURL(track.blob) : track.url;
    if (!source) {
      notify("음악 파일을 찾을 수 없습니다.");
      return;
    }
    if (previousUrl.current?.startsWith("blob:"))
      URL.revokeObjectURL(previousUrl.current);
    previousUrl.current = source;
    setCurrentId(id);
    setPosition(0);
    setDuration(track.duration);
    playbackCounted.current = false;
    audio.dataset.trackId = id;
    audio.src = source;
    audio.load();
    audio.defaultPlaybackRate = playbackRate;
    audio.playbackRate = playbackRate;
    audio.preservesPitch = true;
    try {
      await audio.play();
    } catch (error) {
      if (
        requestId === playRequest.current &&
        !(error instanceof DOMException && error.name === "AbortError")
      ) {
        setPlaying(false);
        notify(
          "재생하지 못했습니다. 지원되는 음악 파일인지, 링크가 유효한지 확인해 주세요.",
        );
      }
    }
  }
  async function recordPlayback() {
    const audio = audioRef.current;
    const id = audio?.dataset.trackId;
    if (
      !id ||
      !audio ||
      audio.paused ||
      audio.readyState < 2 ||
      playbackCounted.current
    )
      return;
    playbackCounted.current = true;
    try {
      applyListeningHistory(await storage.recordPlay(id));
    } catch {
      notify(
        "재생횟수를 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.",
      );
    }
  }
  function applyListeningHistory(saved: Track[]) {
    const byId = new Map(saved.map((track) => [track.id, track]));
    const next = tracksRef.current.map((track) => {
      const stored = byId.get(track.id);
      return stored
        ? {
            ...track,
            ...mergePlayCounts(track, stored),
            lastPlayedAt:
              Math.max(track.lastPlayedAt || 0, stored.lastPlayedAt || 0) ||
              undefined,
            recentRemovedAt: stored.recentRemovedAt,
          }
        : track;
    });
    tracksRef.current = next;
    setTracks(next);
    setEditing((previous) => {
      if (!previous) return previous;
      const stored = byId.get(previous.id);
      return stored
        ? { ...previous, ...mergePlayCounts(previous, stored) }
        : previous;
    });
  }
  async function manageListeningHistory(
    action: "remove" | "reset",
    ids: string[],
  ) {
    if (historyWriteBusy.current || !ids.length) return;
    historyWriteBusy.current = true;
    setHistorySaving(true);
    try {
      const saved =
        action === "remove"
          ? await storage.removeRecent(ids)
          : await storage.resetPlayCounts(ids);
      applyListeningHistory(saved);
      if (action === "remove")
        setSelectedTrackIds((previous) =>
          previous.filter((id) => !ids.includes(id)),
        );
      notify(
        action === "remove"
          ? "선택한 곡을 최근 재생에서 제거했어요. 음악은 라이브러리에 유지됩니다."
          : "재생횟수를 0으로 초기화했어요. 최근 재생 기록은 유지됩니다.",
      );
    } catch {
      notify("변경 사항을 저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      historyWriteBusy.current = false;
      setHistorySaving(false);
    }
  }
  async function loadTrackLyrics(track: Track) {
    if (lyricsRequests.current.has(track.id)) return;
    lyricsRequests.current.add(track.id);
    setLyricsLoadingId(track.id);
    try {
      const blob =
        track.blob || (track.url ? await fetchAudio(track.url) : undefined);
      if (!blob) throw new Error("음악 파일을 찾을 수 없습니다.");
      const lyrics = await readEmbeddedLyrics(blob);
      const latest = tracksRef.current.find((item) => item.id === track.id);
      if (latest)
        await saveTrack({
          ...latest,
          lyrics,
          lyricsVersion: LYRICS_VERSION,
          lyricsStatus: lyrics ? "found" : "none",
        });
    } catch {
      const latest = tracksRef.current.find((item) => item.id === track.id);
      if (latest)
        await saveTrack({
          ...latest,
          lyricsStatus: "unavailable",
          lyricsVersion: LYRICS_VERSION,
        });
    } finally {
      lyricsRequests.current.delete(track.id);
      setLyricsLoadingId((id) => (id === track.id ? undefined : id));
    }
  }
  function playResults(random = false) {
    const ids = results.map((t) => t.id);
    if (!ids.length) return;
    if (random) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
    }
    void startTrack(ids[0], ids);
  }
  function next(direction = 1, ended = false) {
    const ids = queue.filter((id) =>
      tracksRef.current.some((t) => t.id === id),
    );
    if (!ids.length) return;
    if (ended && repeat === 2) {
      if (audioRef.current) {
        playbackCounted.current = false;
        audioRef.current.currentTime = 0;
        void audioRef.current
          .play()
          .catch(() => notify("재생 버튼을 눌러 다시 시작해 주세요."));
      }
      return;
    }
    const index = ids.indexOf(currentId || "");
    let nextIndex = index + direction;
    if (shuffle && direction > 0 && ids.length > 1) {
      const choices = ids.filter((id) => id !== currentId);
      void startTrack(choices[Math.floor(Math.random() * choices.length)]);
      return;
    }
    if (ended && nextIndex >= ids.length && repeat === 0) {
      setPlaying(false);
      return;
    }
    nextIndex = (nextIndex + ids.length) % ids.length;
    void startTrack(ids[nextIndex]);
  }
  function togglePlayback() {
    sleepPausedRef.current = false;
    const audio = audioRef.current;
    if (!currentId) {
      playResults();
      return;
    }
    if (!audio) return;
    if (audio.ended) playbackCounted.current = false;
    if (!audio.paused) audio.pause();
    else
      void audio.play().catch((error) => {
        if (!(error instanceof DOMException && error.name === "AbortError"))
          notify("재생을 시작할 수 없습니다. 파일 또는 링크를 확인해 주세요.");
      });
  }
  function seekBy(delta: number) {
    const audio = audioRef.current;
    if (!audio?.src || !Number.isFinite(audio.duration)) return;
    const target = Math.max(
      0,
      Math.min(audio.duration, audio.currentTime + delta),
    );
    audio.currentTime = target;
    setPosition(target);
  }
  async function saveSelectedTags(event: FormEvent) {
    event.preventDefault();
    const tags = normalizeTags(tagDraft);
    if (!tags.length || tagWriteBusy.current) return;
    tagWriteBusy.current = true;
    setTagSaving(true);
    try {
      let count = 0;
      for (const track of selectedTracks) {
        const saved = await storage.updateTags(track.id, tags, tagAction);
        if (!saved) continue;
        const next = tracksRef.current.map((value) =>
          value.id === saved.id ? { ...value, tags: saved.tags } : value,
        );
        tracksRef.current = next;
        setTracks(next);
        count++;
      }
      setModal(null);
      setTagDraft("");
      notify(
        `${count}곡의 태그를 ${tagAction === "add" ? "추가" : "제거"}했어요.`,
      );
    } catch {
      notify(
        "일부 곡의 태그를 저장하지 못했습니다. 완료된 변경은 유지되니 다시 시도해 주세요.",
      );
    } finally {
      tagWriteBusy.current = false;
      setTagSaving(false);
    }
  }
  async function toggleFavorite(track: Track) {
    await saveTrack({ ...track, favorite: !track.favorite });
  }
  async function removeTrack(track: Track) {
    if (
      !window.confirm(
        `“${track.title}”을 라이브러리에서 삭제할까요? 원본 파일은 삭제되지 않습니다.`,
      )
    )
      return;
    try {
      await storage.deleteTrack(track.id);
      setTracks((old) => old.filter((t) => t.id !== track.id));
      setQueue((old) => old.filter((id) => id !== track.id));
      if (currentId === track.id) {
        audioRef.current?.pause();
        audioRef.current?.removeAttribute("src");
        audioRef.current?.load();
        setCurrentId(undefined);
        setPosition(0);
        setDuration(0);
      }
      setEditing(null);
      notify("라이브러리에서 삭제했어요.");
    } catch {
      notify("삭제하지 못했습니다. 다시 시도해 주세요.");
    }
  }
  function openPlaylistComposer(ids: string[] = [], empty = false) {
    setPlaylistCandidateIds([...new Set(ids)]);
    setPlaylistIncludeTracks(!empty);
    setPlaylistMode(empty || !playlists.length ? "new" : "existing");
    setPlaylistDestinations(
      playlistTargetHint && playlists.some((p) => p.id === playlistTargetHint)
        ? [playlistTargetHint]
        : [],
    );
    setPlaylistName("");
    setEditing(null);
    setSidebarOpen(false);
    setModal("playlist");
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
  async function savePlaylist(e: FormEvent) {
    e.preventDefault();
    const name = playlistName.trim();
    if (!name || playlistWriteBusy.current) return;
    playlistWriteBusy.current = true;
    setPlaylistSaving(true);
    const list: Playlist = {
      id: crypto.randomUUID(),
      name,
      order:
        Math.max(
          -1,
          ...playlistsRef.current.map((playlist) => playlist.order ?? 0),
        ) + 1,
      trackIds: playlistIncludeTracks
        ? playlistCandidates.map((t) => t.id)
        : [],
    };
    try {
      await storage.savePlaylist(list);
      setPlaylists((old) => [...old, list]);
      setPlaylistName("");
      setModal(null);
      changeView(list.id);
      notify(
        list.trackIds.length
          ? `${list.trackIds.length}곡을 “${name}”에 저장했어요.`
          : `“${name}”을 만들었어요. 음악은 원하는 때에 담아 보세요.`,
      );
    } catch {
      notify("플레이리스트를 저장하지 못했습니다. 저장 공간을 확인해 주세요.");
    } finally {
      playlistWriteBusy.current = false;
      setPlaylistSaving(false);
    }
  }
  async function addToPlaylists() {
    if (
      playlistWriteBusy.current ||
      !playlistCandidates.length ||
      !playlistDestinations.length
    )
      return;
    playlistWriteBusy.current = true;
    setPlaylistSaving(true);
    try {
      let added = 0;
      for (const id of playlistDestinations) {
        const result = await storage.addToPlaylist(
          id,
          playlistCandidates.map((t) => t.id),
        );
        setPlaylists((old) =>
          old.map((p) => (p.id === id ? result.playlist : p)),
        );
        added += result.changedCount;
      }
      setModal(null);
      setSelectedTrackIds([]);
      setPlaylistTargetHint(undefined);
      notify(
        added
          ? `${playlistDestinations.length}개 플레이리스트에 음악을 담았어요. 중복 곡은 제외했어요.`
          : "선택한 음악이 이미 담겨 있어요.",
      );
    } catch (error) {
      notify(
        error instanceof Error && error.message.includes("찾을 수")
          ? error.message
          : "일부 목록에 저장하지 못했습니다. 완료된 목록은 유지되니 다시 시도해 주세요.",
      );
    } finally {
      playlistWriteBusy.current = false;
      setPlaylistSaving(false);
    }
  }
  async function removeFromCurrentPlaylist(ids: string[]) {
    if (!selectedPlaylist || playlistWriteBusy.current) return;
    playlistWriteBusy.current = true;
    try {
      const result = await storage.removeFromPlaylist(selectedPlaylist.id, ids);
      setPlaylists((old) =>
        old.map((p) => (p.id === result.playlist.id ? result.playlist : p)),
      );
      setSelectedTrackIds((old) => old.filter((id) => !ids.includes(id)));
      notify(
        `${result.changedCount}곡을 이 플레이리스트에서 뺐어요. 음악은 라이브러리에 남아 있어요.`,
      );
    } catch {
      notify("목록에서 곡을 빼지 못했습니다. 다시 시도해 주세요.");
    } finally {
      playlistWriteBusy.current = false;
    }
  }
  async function deletePlaylist() {
    if (
      !selectedPlaylist ||
      !window.confirm(
        `“${selectedPlaylist.name}” 플레이리스트를 삭제할까요? 음악은 라이브러리에 남습니다.`,
      )
    )
      return;
    try {
      await storage.deletePlaylist(selectedPlaylist.id);
      setPlaylists((old) => old.filter((p) => p.id !== selectedPlaylist.id));
      setView("library");
    } catch {
      notify("플레이리스트를 삭제하지 못했습니다.");
    }
  }
  function openPlaylistRename(playlist: Playlist) {
    setRenamingPlaylistId(playlist.id);
    setRenameValue(playlist.name);
    setSidebarOpen(false);
    setModal("rename-playlist");
  }
  async function renamePlaylist(event: FormEvent) {
    event.preventDefault();
    if (!renamingPlaylistId || !renameValue.trim() || playlistWriteBusy.current)
      return;
    playlistWriteBusy.current = true;
    setPlaylistSaving(true);
    try {
      const { playlist } = await storage.renamePlaylist(
        renamingPlaylistId,
        renameValue,
      );
      setPlaylists((old) =>
        old.map((previous) =>
          previous.id === playlist.id ? playlist : previous,
        ),
      );
      setModal(null);
      notify("플레이리스트 이름을 변경했어요.");
    } catch {
      notify("이름을 변경하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      playlistWriteBusy.current = false;
      setPlaylistSaving(false);
    }
  }
  async function persistPlaylistMove(
    id: string,
    targetId: string,
    after: boolean,
  ) {
    if (playlistWriteBusy.current) return;
    const previous = playlistsRef.current;
    const next = movePlaylist(previous, id, targetId, after);
    if (
      next.map((playlist) => playlist.id).join() ===
      previous.map((playlist) => playlist.id).join()
    )
      return;
    playlistWriteBusy.current = true;
    playlistsRef.current = next;
    setPlaylists(next);
    try {
      const saved = await storage.savePlaylistOrder(
        next.map((playlist) => playlist.id),
      );
      playlistsRef.current = saved;
      setPlaylists(saved);
      notify("플레이리스트 순서를 저장했어요.");
    } catch {
      playlistsRef.current = previous;
      setPlaylists(previous);
      notify("순서를 저장하지 못해 이전 순서로 되돌렸어요.");
    } finally {
      playlistWriteBusy.current = false;
    }
  }
  function beginPlaylistDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    id: string,
  ) {
    if (event.button !== 0 || playlistWriteBusy.current) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const drag: PlaylistDrag = {
      id,
      targetId: id,
      after: false,
      pointerId: event.pointerId,
      startY: event.clientY,
      moved: false,
    };
    playlistDragRef.current = drag;
    setPlaylistDrag(drag);
  }
  function movePlaylistDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = playlistDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved = drag.moved || Math.abs(event.clientY - drag.startY) > 4;
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-playlist-id]");
    const rect = target?.getBoundingClientRect();
    const next = {
      ...drag,
      moved,
      targetId: target?.dataset.playlistId ?? "",
      after: rect ? event.clientY > rect.top + rect.height / 2 : false,
    };
    playlistDragRef.current = next;
    setPlaylistDrag(next);
    const nav = playlistNavRef.current;
    if (nav) {
      const bounds = nav.getBoundingClientRect();
      if (event.clientY < bounds.top + 25) nav.scrollTop -= 10;
      else if (event.clientY > bounds.bottom - 25) nav.scrollTop += 10;
    }
  }
  function endPlaylistDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    cancelled = false,
  ) {
    const drag = playlistDragRef.current;
    playlistDragRef.current = null;
    setPlaylistDrag(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (!cancelled && drag?.moved && drag.targetId)
      void persistPlaylistMove(drag.id, drag.targetId, drag.after);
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
  function seek(e: ChangeEvent<HTMLInputElement>) {
    const value = Number(e.target.value);
    if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
      audioRef.current.currentTime = value;
      setPosition(value);
    }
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
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            changeView("library");
          }}
        >
          <span className="brand-icon">
            <AudioLines size={24} strokeWidth={2.5} />
          </span>
          mytunes<span className="brand-dot">.</span>
        </a>
        <div className="workspace-label">YOUR MUSIC, YOUR SPACE</div>
        <div className="nav-label">라이브러리</div>
        <nav aria-label="음악 라이브러리">
          <button
            className={`nav-item ${view === "library" ? "active" : ""}`}
            onClick={() => changeView("library")}
          >
            <Library size={19} />
            <span>모든 음악</span>
            <span className="nav-count">{tracks.length}</span>
          </button>
          <button
            className={`nav-item ${view === "favorites" ? "active" : ""}`}
            onClick={() => changeView("favorites")}
          >
            <Heart size={19} />
            <span>좋아하는 음악</span>
            <span className="nav-count">
              {tracks.filter((t) => t.favorite).length}
            </span>
          </button>
          <button
            className={`nav-item ${view === "recent" ? "active" : ""}`}
            onClick={() => changeView("recent")}
          >
            <History size={19} />
            <span>최근 재생</span>
            <span className="nav-count">{recentTracks.length}</span>
          </button>
        </nav>
        <div className="nav-label playlist-label">
          플레이리스트
          <IconButton
            label="새 플레이리스트 만들기"
            disabled={!ready}
            onClick={() =>
              openPlaylistComposer(
                results.map((t) => t.id),
                true,
              )
            }
          >
            <Plus size={16} />
          </IconButton>
        </div>
        <div
          ref={playlistNavRef}
          className="playlist-nav"
          tabIndex={0}
          role="region"
          aria-label="저장한 플레이리스트"
        >
          {playlists.length ? (
            playlists.map((p) => (
              <div
                key={p.id}
                data-playlist-id={p.id}
                className={`playlist-nav-row ${view === p.id ? "active" : ""} ${playlistDrag?.id === p.id && playlistDrag.moved ? "is-dragging" : ""} ${playlistDrag?.moved && playlistDrag.targetId === p.id && playlistDrag.id !== p.id ? (playlistDrag.after ? "drop-after" : "drop-before") : ""}`}
              >
                <button
                  className="playlist-drag-handle"
                  aria-label={`${p.name} 순서 변경`}
                  title="드래그하여 순서 변경 · Alt+↑/↓"
                  onPointerDown={(event) => beginPlaylistDrag(event, p.id)}
                  onPointerMove={movePlaylistDrag}
                  onPointerUp={endPlaylistDrag}
                  onPointerCancel={(event) => endPlaylistDrag(event, true)}
                  onKeyDown={(event) => {
                    if (
                      !event.altKey ||
                      !["ArrowUp", "ArrowDown"].includes(event.key)
                    )
                      return;
                    event.preventDefault();
                    const index = playlistsRef.current.findIndex(
                      (playlist) => playlist.id === p.id,
                    );
                    const direction = event.key === "ArrowDown" ? 1 : -1;
                    const target = playlistsRef.current[index + direction];
                    if (target)
                      void persistPlaylistMove(p.id, target.id, direction > 0);
                  }}
                >
                  <GripVertical size={15} />
                </button>
                <button
                  className={`nav-item ${view === p.id ? "active" : ""}`}
                  onClick={() => changeView(p.id)}
                  title={p.name}
                >
                  <ListMusic size={16} />
                  <span>{p.name}</span>
                  <span className="nav-count">
                    {
                      p.trackIds.filter((id) =>
                        tracks.some((track) => track.id === id),
                      ).length
                    }
                  </span>
                </button>
                <IconButton
                  label={`${p.name} 이름 수정`}
                  className="playlist-rename"
                  onClick={() => openPlaylistRename(p)}
                >
                  <Pencil size={13} />
                </IconButton>
              </div>
            ))
          ) : (
            <div className="playlist-hint">
              마음에 드는 흐름을
              <br />
              플레이리스트로 담아 보세요.
            </div>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="local-note">
            <span className="status-dot" />
            오직 이 브라우저에 저장<div>내 음악은 내 공간에.</div>
          </div>
          <button className="about-button" onClick={() => setModal("about")}>
            <Info size={16} />
            mytunes 알아보기
            <ChevronRight size={15} />
          </button>
        </div>
      </aside>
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
                        setTagDraft("");
                        setTagAction("add");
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
            ) : layout === "list" ? (
              <div className="track-table">
                <table>
                  <thead>
                    <tr>
                      <th className="selection-cell">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          ref={(element) => {
                            if (element)
                              element.indeterminate =
                                !allVisibleSelected &&
                                results.some((t) =>
                                  selectedTrackIds.includes(t.id),
                                );
                          }}
                          onChange={toggleVisibleSelection}
                          aria-label="현재 결과 전체 선택"
                        />
                      </th>

                      <th className="track-title-cell">곡 정보</th>
                      <th className="album-cell">앨범</th>
                      <th className="genre-cell">장르</th>
                      <th className="bpm-cell">BPM</th>
                      <th className="source-cell">소스</th>
                      <th className="play-count-cell" scope="col">
                        재생횟수
                      </th>
                      <th className="time-cell">
                        <span className="sr-only">재생 시간</span>
                        <Headphones size={14} />
                      </th>
                      <th>
                        <span className="sr-only">작업</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((t) => (
                      <tr
                        key={t.id}
                        className={`${currentId === t.id ? "current-row" : ""} ${selectedTrackIds.includes(t.id) ? "selected-track-row" : ""}`}
                        onDoubleClick={(event) => {
                          if (
                            (event.target as HTMLElement).closest(
                              "button,input,a",
                            )
                          )
                            return;
                          void startTrack(
                            t.id,
                            results.map((track) => track.id),
                          );
                        }}
                      >
                        <td
                          className="selection-cell"
                          onDoubleClick={(event) => event.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedTrackIds.includes(t.id)}
                            onChange={() => toggleTrackSelection(t.id)}
                            aria-label={`${t.title} 선택`}
                          />
                        </td>

                        <td>
                          <div className="track-info">
                            <button
                              className="cover-button"
                              aria-label={`${t.title} 재생`}
                              onClick={() =>
                                void startTrack(
                                  t.id,
                                  results.map((track) => track.id),
                                )
                              }
                            >
                              <Cover track={t} />
                              <span className="cover-play-overlay">
                                {currentId === t.id && playing ? (
                                  <AudioLines size={18} />
                                ) : (
                                  <Play size={16} fill="currentColor" />
                                )}
                              </span>
                            </button>
                            <div className="track-labels">
                              <button
                                className="track-name"
                                title="눌러서 재생"
                                onClick={() =>
                                  void startTrack(
                                    t.id,
                                    results.map((track) => track.id),
                                  )
                                }
                              >
                                <strong>{t.title}</strong>
                                <span>{t.artist}</span>
                              </button>
                              <TrackAnnotations
                                showLyrics={false}
                                track={t}
                                loading={
                                  lyricsLoadingId === t.id ||
                                  lyricsRequests.current.has(t.id)
                                }
                                onCheck={() => void loadTrackLyrics(t)}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="album-cell">
                          <span className="cell-ellipsis">
                            {t.album || "—"}
                          </span>
                        </td>
                        <td className="genre-cell">
                          {t.genre ? (
                            <span className="genre-tag">{t.genre}</span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="bpm-cell">
                          <span
                            className={`bpm-value ${t.bpm ? "" : "muted"}`}
                            title={
                              t.bpmSource === "analysis"
                                ? "오디오 분석으로 추정한 BPM"
                                : t.bpmSource === "manual"
                                  ? "직접 입력한 BPM"
                                  : "파일 태그의 BPM"
                            }
                          >
                            {t.analysis === "pending" ? (
                              <LoaderCircle size={14} className="spin" />
                            ) : (
                              <>
                                {t.bpm || "—"}
                                {t.bpmSource === "analysis" && <i>≈</i>}
                              </>
                            )}
                          </span>
                        </td>
                        <td className="source-cell">
                          <span className="source-badge">
                            {t.source === "url" ? (
                              <Link2 size={12} />
                            ) : (
                              <FileAudio size={12} />
                            )}
                            <span>
                              {t.source === "url"
                                ? "링크"
                                : t.source === "demo"
                                  ? "데모"
                                  : t.format}
                            </span>
                          </span>
                        </td>
                        <td className="play-count-cell">
                          <span
                            className="cell-ellipsis"
                            title={`${getPlayCount(t).toLocaleString("ko-KR")}회 재생`}
                          >
                            {getPlayCount(t).toLocaleString("ko-KR")}
                          </span>
                        </td>
                        <td className="time-cell">
                          {t.duration ? formatTime(t.duration) : "—"}
                        </td>
                        <td className="row-actions">
                          <IconButton
                            label={`${t.title} 플레이리스트에 추가`}
                            onClick={() => openPlaylistComposer([t.id])}
                          >
                            <ListPlus size={16} />
                          </IconButton>
                          {selectedPlaylist && (
                            <IconButton
                              label={`${t.title} 이 플레이리스트에서 빼기`}
                              className="remove-playlist-track"
                              onClick={() =>
                                void removeFromCurrentPlaylist([t.id])
                              }
                            >
                              <Minus size={15} />
                            </IconButton>
                          )}
                          <IconButton
                            label={`${t.title} ${t.favorite ? "좋아요 취소" : "좋아요"}`}
                            className={t.favorite ? "liked" : ""}
                            onClick={() => void toggleFavorite(t)}
                          >
                            <Heart
                              size={16}
                              fill={t.favorite ? "currentColor" : "none"}
                            />
                          </IconButton>
                          <IconButton
                            label={`${t.title} 정보 및 편집`}
                            onClick={() => setEditing(t)}
                          >
                            <Ellipsis size={18} />
                          </IconButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="track-grid">
                {results.map((t) => (
                  <article
                    key={t.id}
                    className={
                      currentId === t.id
                        ? "track-card current-card"
                        : "track-card"
                    }
                  >
                    <div className="card-art">
                      <Cover track={t} />
                      <label className="card-selection">
                        <input
                          type="checkbox"
                          checked={selectedTrackIds.includes(t.id)}
                          onChange={() => toggleTrackSelection(t.id)}
                          aria-label={`${t.title} 선택`}
                        />
                      </label>
                      <button
                        className="card-play"
                        aria-label={`${t.title} 재생`}
                        onClick={() =>
                          void startTrack(
                            t.id,
                            results.map((r) => r.id),
                          )
                        }
                      >
                        <Play size={21} fill="currentColor" />
                      </button>
                      <IconButton
                        label={`${t.title} ${t.favorite ? "좋아요 취소" : "좋아요"}`}
                        className={`card-heart ${t.favorite ? "liked" : ""}`}
                        onClick={() => void toggleFavorite(t)}
                      >
                        <Heart
                          size={17}
                          fill={t.favorite ? "currentColor" : "none"}
                        />
                      </IconButton>
                    </div>
                    <button
                      className="card-name"
                      title="눌러서 재생"
                      onClick={() =>
                        void startTrack(
                          t.id,
                          results.map((track) => track.id),
                        )
                      }
                    >
                      <strong>{t.title}</strong>
                      <span>{t.artist}</span>
                    </button>
                    <TrackAnnotations
                      showLyrics={false}
                      track={t}
                      loading={
                        lyricsLoadingId === t.id ||
                        lyricsRequests.current.has(t.id)
                      }
                      onCheck={() => void loadTrackLyrics(t)}
                    />
                    <div className="card-meta">
                      <span>
                        {t.bpm
                          ? `${t.bpmSource === "analysis" ? "≈ " : ""}${t.bpm} BPM`
                          : "BPM 미확인"}
                      </span>
                      <span>{t.genre || t.format}</span>
                      <IconButton
                        label={`${t.title} 플레이리스트에 추가`}
                        onClick={() => openPlaylistComposer([t.id])}
                      >
                        <ListPlus size={16} />
                      </IconButton>
                      {selectedPlaylist && (
                        <IconButton
                          label={`${t.title} 이 플레이리스트에서 빼기`}
                          className="remove-playlist-track"
                          onClick={() => void removeFromCurrentPlaylist([t.id])}
                        >
                          <Minus size={15} />
                        </IconButton>
                      )}
                      <IconButton
                        label={`${t.title} 정보 및 편집`}
                        onClick={() => setEditing(t)}
                      >
                        <Ellipsis size={17} />
                      </IconButton>
                    </div>
                  </article>
                ))}
              </div>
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
          position={position}
          loading={
            !!current &&
            (lyricsLoadingId === current.id ||
              lyricsRequests.current.has(current.id))
          }
          onClose={() => setLyricsOpen(false)}
          onRetry={() => {
            if (current) void loadTrackLyrics(current);
          }}
          onSeek={(time) => {
            const audio = audioRef.current;
            if (audio && Number.isFinite(audio.duration)) {
              const target = Math.max(0, Math.min(time, audio.duration));
              audio.currentTime = target;
              setPosition(target);
            }
          }}
        />
      )}
      {queueOpen && (
        <aside className="queue-panel" aria-label="재생 대기열">
          <div className="queue-heading">
            <div>
              <span className="eyebrow">UP NEXT</span>
              <h2>지금의 플레이리스트</h2>
            </div>
            <IconButton label="대기열 닫기" onClick={() => setQueueOpen(false)}>
              <X size={19} />
            </IconButton>
          </div>
          <p className="queue-description">
            재생을 시작한 결과 목록 · {queue.length}곡
          </p>
          {!queue.length && (
            <div className="queue-empty">
              <ListMusic size={30} />
              <p>
                음악을 재생하면
                <br />
                다음 곡을 여기서 볼 수 있어요.
              </p>
            </div>
          )}
          <div className="queue-list">
            {queue.map((id, i) =>
              tracks.find((t) => t.id === id) ? (
                <button
                  className={`queue-track ${currentId === id ? "active" : ""}`}
                  key={id}
                  onClick={() => void startTrack(id)}
                >
                  <span className="queue-index">
                    {currentId === id && playing ? (
                      <AudioLines size={15} />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <Cover track={tracks.find((t) => t.id === id)} />
                  <span>
                    <strong>{tracks.find((t) => t.id === id)!.title}</strong>
                    <small>{tracks.find((t) => t.id === id)!.artist}</small>
                  </span>
                  {currentId === id && <span className="queue-now">NOW</span>}
                </button>
              ) : null,
            )}
          </div>
        </aside>
      )}
      <footer
        className="player"
        aria-label="음악 플레이어"
        style={coverColors.style}
      >
        <div className="player-track">
          <button
            className={`player-cover-tone ${coverColors.enabled ? "is-active" : ""}`}
            aria-label={
              coverColors.enabled ? "앨범 색감 끄기" : "앨범 색감 켜기"
            }
            aria-pressed={coverColors.enabled}
            title={`${coverColors.enabled ? "앨범 색감 켜짐 · 클릭하여 끄기" : "앨범 색감 꺼짐 · 클릭하여 켜기"} · 커버가 없으면 테마 색을 유지해요`}
            onClick={() => coverColors.setEnabled(!coverColors.enabled)}
          >
            <Cover track={current} />
            <span>
              <svg
                className="cover-color-palette"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M12 3a9 9 0 0 0 0 18c1.5 0 2.1-1.6 1.1-2.7-.8-.8-.2-2.3 1.1-2.3H17a5 5 0 0 0 5-5c0-4.5-4.5-8-10-8Z" />
                <circle cx="7" cy="11" r="1.25" />
                <circle cx="10" cy="7" r="1.25" />
                <circle cx="15" cy="7" r="1.25" />
                <circle cx="18" cy="11" r="1.25" />
              </svg>
            </span>
          </button>
          <div className="player-track-text">
            <strong>{current?.title || "당신의 음악을 기다리고 있어요"}</strong>
            <span>
              {current?.artist || "좋아하는 음악으로 하루를 채워 보세요"}
            </span>
          </div>
          {current && (
            <IconButton
              label={
                current.favorite ? "현재 곡 좋아요 취소" : "현재 곡 좋아요"
              }
              className={current.favorite ? "liked" : ""}
              onClick={() => void toggleFavorite(current)}
            >
              <Heart
                size={17}
                fill={current.favorite ? "currentColor" : "none"}
              />
            </IconButton>
          )}
        </div>
        <div className="player-center">
          <div className="playback-controls">
            <IconButton
              label={shuffle ? "셔플 끄기" : "셔플 켜기"}
              aria-pressed={shuffle}
              className={shuffle ? "enabled" : ""}
              onClick={() => setShuffle((v) => !v)}
            >
              <Shuffle size={16} />
            </IconButton>
            <IconButton
              label="이전 곡"
              title="이전 곡 · Ctrl/Cmd + ←"
              disabled={!current}
              onClick={() => {
                if (position > 3 && audioRef.current)
                  audioRef.current.currentTime = 0;
                else next(-1);
              }}
            >
              <SkipBack size={19} fill="currentColor" />
            </IconButton>
            <button
              className="main-play"
              aria-label={playing ? "일시 정지" : "재생"}
              title="Space · 재생/일시정지"
              onClick={togglePlayback}
              disabled={!current && !results.length}
            >
              {playing ? (
                <Pause size={19} fill="currentColor" />
              ) : (
                <Play size={19} fill="currentColor" />
              )}
            </button>
            <IconButton
              label="다음 곡"
              title="다음 곡 · Ctrl/Cmd + →"
              disabled={!current}
              onClick={() => next()}
            >
              <SkipForward size={19} fill="currentColor" />
            </IconButton>
            <IconButton
              label={
                repeat === 0
                  ? "전체 반복 켜기"
                  : repeat === 1
                    ? "한 곡 반복 켜기"
                    : "반복 끄기"
              }
              aria-pressed={repeat > 0}
              className={repeat ? "enabled" : ""}
              onClick={() => setRepeat((v) => ((v + 1) % 3) as 0 | 1 | 2)}
            >
              {repeat === 2 ? <Repeat1 size={16} /> : <Repeat size={16} />}
            </IconButton>
          </div>
          <div className="progress-control">
            <PlaybackSpeed
              rate={playbackRate}
              onChange={setPlaybackRate}
              sleepActive={!!sleepDeadline}
              sleepSeconds={sleepSeconds}
              onSleep={setSleepTimer}
              loop={segmentLoop}
              onLoop={applySegmentLoop}
              onClearLoop={() => {
                segmentLoopRef.current = null;
                setSegmentLoop(null);
              }}
              trackId={current?.id}
              duration={duration}
              getPosition={() => audioRef.current?.currentTime ?? 0}
            />
            <span>{formatTime(position)}</span>
            <input
              aria-label="재생 위치"
              title="←/→ · 5초 이동"
              type="range"
              min="0"
              max={duration || 1}
              step="0.1"
              value={Math.min(position, duration || 1)}
              onChange={seek}
              disabled={!current || !duration}
              style={
                {
                  "--progress": `${duration ? (position / duration) * 100 : 0}%`,
                } as React.CSSProperties
              }
            />
            <span>{formatTime(duration)}</span>
          </div>
        </div>
        <div className="player-right">
          <span className="player-bpm">
            {current?.bpm ? (
              <>
                <Activity size={13} />
                {current.bpm}
                <small>BPM</small>
              </>
            ) : null}
          </span>
          <IconButton
            label={muted ? "음소거 해제" : "음소거"}
            onClick={() => setMuted((v) => !v)}
          >
            {muted || !volume ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </IconButton>
          <div className="volume-control">
            <span className="volume-value" aria-hidden="true">
              {muted ? 0 : Math.round(volume * 100)}%
            </span>
            <input
              className="volume-slider"
              type="range"
              aria-label="볼륨"
              aria-valuetext={`${muted ? 0 : Math.round(volume * 100)}%`}
              min="0"
              max="1"
              step="0.01"
              value={muted ? 0 : volume}
              onChange={(e) => {
                setVolume(Number(e.target.value));
                setMuted(false);
              }}
              style={
                {
                  "--progress": `${muted ? 0 : volume * 100}%`,
                } as React.CSSProperties
              }
            />
          </div>
          <span className="player-divider" />
          <IconButton
            label="가사 보기"
            className={`lyrics-toggle ${lyricsOpen ? "enabled" : ""}`}
            aria-pressed={lyricsOpen}
            onClick={() => {
              setLyricsOpen((value) => !value);
              setQueueOpen(false);
            }}
          >
            <LyricsIcon size={21} />
          </IconButton>
          <IconButton
            label="재생 대기열"
            className={queueOpen ? "enabled" : ""}
            aria-pressed={queueOpen}
            onClick={() => {
              setQueueOpen((v) => !v);
              setLyricsOpen(false);
            }}
          >
            <ListMusic size={20} />
          </IconButton>
        </div>
        <PlayerWaveform
          track={current}
          playing={playing}
          position={position}
          volume={volume}
          muted={muted}
          audio={getAudioElement}
        />
      </footer>
      <audio
        ref={audioRef}
        onPlay={() => setPlaying(true)}
        onPlaying={() => void recordPlayback()}
        onPause={() => setPlaying(false)}
        onTimeUpdate={() => setPosition(audioRef.current?.currentTime || 0)}
        onDurationChange={() => {
          const audio = audioRef.current;
          const d = audio?.duration;
          if (d && Number.isFinite(d)) {
            setDuration(d);
            const track = tracksRef.current.find(
              (t) => t.id === audio?.dataset.trackId,
            );
            if (track && Math.abs(track.duration - d) > 0.5) {
              void saveTrack({ ...track, duration: d });
            }
          }
        }}
        onEnded={handleEnded}
        onError={() => {
          setPlaying(false);
          if (audioRef.current?.getAttribute("src"))
            notify(
              "이 음악을 재생할 수 없습니다. 지원 형식이나 링크 서버의 접근 권한을 확인해 주세요.",
            );
        }}
      />
      {modal === "theme" && (
        <Dialog
          title="오늘은 어떤 분위기인가요?"
          eyebrow="SET YOUR MOOD"
          close={closeModal}
        >
          <p className="dialog-description">
            컬러와 글꼴로, 내 취향에 가까운 공간을 만들어 보세요.
            <br />
            선택하는 순간 화면 전체에 적용됩니다.
          </p>
          <div
            className="tab-bar appearance-tabs"
            role="tablist"
            aria-label="디자인 설정 종류"
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === "Home"
                  ? "color"
                  : event.key === "End"
                    ? "font"
                    : appearanceTab === "color"
                      ? "font"
                      : "color";
              setAppearanceTab(next);
              document.getElementById(`appearance-${next}-tab`)?.focus();
            }}
          >
            <button
              role="tab"
              id="appearance-color-tab"
              aria-selected={appearanceTab === "color"}
              aria-controls="appearance-color-panel"
              tabIndex={appearanceTab === "color" ? 0 : -1}
              className={appearanceTab === "color" ? "active" : ""}
              onClick={() => setAppearanceTab("color")}
            >
              <Palette size={15} />
              컬러
            </button>
            <button
              role="tab"
              id="appearance-font-tab"
              aria-selected={appearanceTab === "font"}
              aria-controls="appearance-font-panel"
              tabIndex={appearanceTab === "font" ? 0 : -1}
              className={appearanceTab === "font" ? "active" : ""}
              onClick={() => setAppearanceTab("font")}
            >
              <Type size={15} />
              글꼴
            </button>
          </div>
          <div
            role="tabpanel"
            id="appearance-color-panel"
            aria-labelledby="appearance-color-tab"
            hidden={appearanceTab !== "color"}
          >
            <fieldset className="theme-options">
              <legend className="sr-only">화면 테마 선택</legend>
              {themes.map((option) => (
                <label
                  className={`theme-option ${theme === option.id ? "is-selected" : ""}`}
                  key={option.id}
                  style={
                    {
                      "--preview-bg": option.background,
                      "--preview-surface": option.surface,
                      "--preview-accent": option.accent,
                    } as React.CSSProperties
                  }
                >
                  <input
                    type="radio"
                    name="theme"
                    value={option.id}
                    className="sr-only"
                    checked={theme === option.id}
                    onChange={() =>
                      setThemeStorageError(!selectTheme(option.id))
                    }
                    aria-label={`${option.name} 테마`}
                  />
                  <div className="theme-preview" aria-hidden="true">
                    <div className="preview-sidebar">
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="preview-main">
                      <div className="preview-top">
                        <i />
                        <i />
                      </div>
                      <div className="preview-hero">
                        <span />
                        <i />
                      </div>
                      <div className="preview-tracks">
                        <i />
                        <i />
                        <i />
                      </div>
                    </div>
                    <div className="preview-player">
                      <span />
                      <i />
                      <span />
                    </div>
                  </div>
                  <div className="theme-option-heading">
                    <strong>{option.name}</strong>
                    <span>{option.english}</span>
                    <span className="theme-check" aria-hidden="true">
                      {theme === option.id && <Check size={12} />}
                    </span>
                  </div>
                  <span className="theme-option-description">
                    {option.description}
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="theme-status" role="status">
              <Check size={14} />
              {currentTheme.name} 테마 적용 중
              {themeStorageError
                ? " · 현재 화면에만 적용됩니다. 설정을 저장할 수 없어요."
                : " · 다음 방문에도 기억할게요."}
            </p>
            {pantoneSource && (
              <a
                className="pantone-source"
                href={pantoneSource.url}
                target="_blank"
                rel="noreferrer"
              >
                {pantoneSource.year} 팬톤 올해의 컬러 · {pantoneSource.name}
                <ExternalLink size={12} />
              </a>
            )}
          </div>
          <div
            role="tabpanel"
            id="appearance-font-panel"
            aria-labelledby="appearance-font-tab"
            hidden={appearanceTab !== "font"}
          >
            <fieldset className="font-options">
              <legend className="sr-only">글꼴 스타일 선택</legend>
              {typographyStyles.map((option) => (
                <label
                  className={`font-option ${typography === option.id ? "is-selected" : ""}`}
                  key={option.id}
                >
                  <input
                    className="sr-only"
                    type="radio"
                    name="typography"
                    value={option.id}
                    checked={typography === option.id}
                    onChange={() =>
                      setTypographyStorageError(!selectTypography(option.id))
                    }
                    aria-label={`${option.name} 글꼴`}
                  />
                  <div className="font-option-heading">
                    <strong>{option.name}</strong>
                    <span>{option.english}</span>
                    <span className="theme-check" aria-hidden="true">
                      {typography === option.id && <Check size={12} />}
                    </span>
                  </div>
                  <div
                    className={`font-preview font-preview-${option.id}`}
                    aria-hidden="true"
                  >
                    <span>음악이 머무는 자리</span>
                    <span>Find your rhythm.</span>
                  </div>
                  <p>{option.description}</p>
                  <small>{option.fonts}</small>
                </label>
              ))}
            </fieldset>
            <p className="theme-status" role="status">
              <Check size={14} />
              {
                typographyStyles.find((style) => style.id === typography)!.name
              }{" "}
              글꼴 적용 중
              {typographyStorageError
                ? " · 현재 화면에만 적용됩니다. 설정을 저장할 수 없어요."
                : " · 테마와 별도로 기억할게요."}
            </p>
            <p className="font-readability-note">
              곡명과 제목은 분위기 있게, BPM과 재생 시간은 또렷하게.
            </p>
          </div>
          <button className="primary full-width" onClick={closeModal}>
            이 분위기로 듣기
            <Headphones size={16} />
          </button>
        </Dialog>
      )}
      {modal === "add" && (
        <Dialog
          title="새로운 음악을 만나 보세요"
          eyebrow="GROW YOUR COLLECTION"
          close={closeModal}
        >
          <p className="dialog-description">
            좋아하는 음악을 나만의 라이브러리에 담아 보세요.
          </p>
          <div className="tab-bar">
            <button
              className={addTab === "file" ? "active" : ""}
              onClick={() => setAddTab("file")}
            >
              <FolderOpen size={16} />
              로컬 파일
            </button>
            <button
              className={addTab === "url" ? "active" : ""}
              onClick={() => setAddTab("url")}
            >
              <Link2 size={16} />
              음악 링크
            </button>
          </div>
          {addTab === "file" ? (
            <>
              <button
                className="upload-zone"
                onClick={() => fileRef.current?.click()}
                disabled={!!busy}
              >
                <span>
                  <Upload size={25} />
                </span>
                <strong>음악 파일을 여기에 놓아 주세요</strong>
                <p>또는 클릭해서 파일 선택</p>
                <small>
                  MP3 · FLAC · WAV · M4A · OGG 등 · 여러 파일 선택 가능
                </small>
              </button>
              <div className="info-callout">
                <Sparkles size={17} />
                <p>
                  곡 정보와 앨범 아트를 자동으로 읽어요.
                  <br />
                  BPM 태그가 없으면 이 기기에서 리듬을 분석합니다.
                </p>
              </div>
            </>
          ) : (
            <form onSubmit={(e) => void importUrl(e)}>
              <label className="form-label">
                음악 파일 URL<span>필수</span>
                <input
                  type="url"
                  required
                  placeholder="https://example.com/music.mp3"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setUrlError("");
                  }}
                />
              </label>
              <label className="form-label">
                곡 제목 <span>선택</span>
                <input
                  placeholder="비워 두면 파일 정보를 사용해요"
                  value={urlTitle}
                  onChange={(e) => setUrlTitle(e.target.value)}
                />
              </label>
              <div className="info-callout">
                <Info size={17} />
                <p>
                  MP3 등의 직접 파일 링크를 넣어 주세요. YouTube·Spotify
                  페이지는 지원하지 않아요. 서버의 CORS 정책에 따라 정보
                  분석이나 재생이 제한될 수 있어요.
                </p>
              </div>
              {urlError && (
                <p className="form-error" role="alert">
                  {urlError}
                </p>
              )}
              <button className="primary full-width" disabled={!!busy}>
                {busy ? (
                  <LoaderCircle size={17} className="spin" />
                ) : (
                  <Plus size={17} />
                )}
                음악 링크 추가
              </button>
            </form>
          )}
          <div className="dialog-privacy">
            <span className="status-dot" />
            계정 없이, 업로드 없이. 음악은 이 브라우저에만.
          </div>
        </Dialog>
      )}
      {modal === "tags" && (
        <Dialog
          title={`${selectedTracks.length}곡의 태그 정리`}
          eyebrow="YOUR OWN LABELS"
          close={closeModal}
        >
          <p className="dialog-description">
            장르와 별도로 나만의 분류를 붙이고, 태그로 음악을 찾아보세요.
          </p>
          <form onSubmit={(event) => void saveSelectedTags(event)}>
            <div className="form-label">
              <label htmlFor="bulk-tag-input">태그</label>
              <TagInput
                id="bulk-tag-input"
                options={tagSuggestions}
                required
                value={tagDraft}
                onChange={setTagDraft}
                placeholder="쉼표로 구분: 드라이브, 잔잔한"
                disabled={tagSaving}
                maxLength={1000}
              />
            </div>
            <label className="form-label">
              적용 방법
              <select
                value={tagAction}
                onChange={(event) =>
                  setTagAction(event.target.value as "add" | "remove")
                }
                disabled={tagSaving}
              >
                <option value="add">기존 태그에 추가</option>
                <option value="remove">입력한 태그만 제거</option>
              </select>
            </label>
            <div className="tag-draft">
              {normalizeTags(tagDraft).map((tag) => (
                <span key={tagKey(tag)}>#{tag}</span>
              ))}
            </div>
            <button
              className="primary full-width"
              disabled={
                tagSaving ||
                !selectedTracks.length ||
                !normalizeTags(tagDraft).length
              }
            >
              {tagSaving ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Tag size={16} />
              )}
              선택한 곡에 적용
            </button>
          </form>
        </Dialog>
      )}
      {modal === "rename-playlist" && (
        <Dialog
          title="플레이리스트 이름 바꾸기"
          eyebrow="A NEW NAME, SAME RHYTHM"
          close={closeModal}
        >
          <p className="dialog-description">
            담아 둔 음악과 순서는 그대로, 새로운 이름을 붙여 보세요.
          </p>
          <form onSubmit={(event) => void renamePlaylist(event)}>
            <label className="form-label">
              플레이리스트 이름
              <input
                required
                maxLength={70}
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                disabled={playlistSaving}
              />
            </label>
            <button
              className="primary full-width"
              disabled={!renameValue.trim() || playlistSaving}
            >
              {playlistSaving ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Check size={16} />
              )}
              이름 저장
            </button>
          </form>
        </Dialog>
      )}
      {modal === "playlist" && (
        <Dialog
          title={
            playlistMode === "new"
              ? "새로운 흐름을 만들어 보세요"
              : "어떤 플레이리스트에 담을까요?"
          }
          eyebrow="MAKE IT YOURS"
          close={closeModal}
        >
          <p className="dialog-description">
            {playlistCandidates.length
              ? `${playlistCandidates.length}곡을 기존 목록에 더하거나, 새 플레이리스트로 시작하세요.`
              : "이름부터 정하고, 좋아하는 곡은 천천히 모아도 좋아요."}
          </p>
          <div className="tab-bar">
            <button
              className={playlistMode === "existing" ? "active" : ""}
              disabled={
                !playlists.length ||
                !playlistCandidates.length ||
                playlistSaving
              }
              onClick={() => setPlaylistMode("existing")}
            >
              <ListMusic size={15} />
              기존 목록에 추가
            </button>
            <button
              className={playlistMode === "new" ? "active" : ""}
              disabled={playlistSaving}
              onClick={() => setPlaylistMode("new")}
            >
              <Plus size={15} />
              새로 만들기
            </button>
          </div>
          {playlistMode === "existing" ? (
            <>
              <div
                className="destination-list"
                role="group"
                aria-label="음악을 담을 플레이리스트"
              >
                {playlists.map((list) => {
                  const pendingCount = playlistCandidates.filter(
                    (track) => !list.trackIds.includes(track.id),
                  ).length;
                  const alreadyAdded = pendingCount === 0;
                  return (
                    <label
                      className={`destination-option ${alreadyAdded ? "already-added" : ""}`}
                      key={list.id}
                    >
                      <input
                        type="checkbox"
                        checked={playlistDestinations.includes(list.id)}
                        disabled={alreadyAdded || playlistSaving}
                        onChange={() =>
                          setPlaylistDestinations((old) =>
                            old.includes(list.id)
                              ? old.filter((id) => id !== list.id)
                              : [...old, list.id],
                          )
                        }
                        aria-label={`${list.name}에 추가`}
                      />
                      <span className="destination-icon">
                        <ListMusic size={20} />
                      </span>
                      <span className="destination-name">
                        <strong>{list.name}</strong>
                        <small>
                          {
                            list.trackIds.filter((id) =>
                              tracks.some((track) => track.id === id),
                            ).length
                          }
                          곡
                        </small>
                      </span>
                      <span className="destination-status">
                        {alreadyAdded ? (
                          <>
                            <Check size={12} />
                            이미 담김
                          </>
                        ) : (
                          `${pendingCount}곡 추가 가능`
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="composer-hint">
                여러 플레이리스트에 한 번에 담을 수 있어요. 중복 곡은
                제외합니다.
              </p>
              <button
                className="primary full-width"
                disabled={
                  !playlistDestinations.length ||
                  playlistSaving ||
                  !playlistCandidates.length
                }
                onClick={() => void addToPlaylists()}
              >
                {playlistSaving ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <ListPlus size={16} />
                )}{" "}
                {playlistDestinations.length
                  ? `${playlistDestinations.length}개 목록에 추가`
                  : "담을 플레이리스트를 선택하세요"}
              </button>
            </>
          ) : (
            <form onSubmit={(event) => void savePlaylist(event)}>
              <label className="form-label">
                플레이리스트 이름
                <input
                  required
                  maxLength={70}
                  placeholder="예: 비 오는 날, 창가에서"
                  value={playlistName}
                  onChange={(event) => setPlaylistName(event.target.value)}
                  disabled={playlistSaving}
                />
              </label>
              {playlistCandidates.length > 0 ? (
                <label className="include-tracks">
                  <input
                    type="checkbox"
                    checked={playlistIncludeTracks}
                    onChange={(event) =>
                      setPlaylistIncludeTracks(event.target.checked)
                    }
                    disabled={playlistSaving}
                  />
                  <span>
                    <strong>
                      지금 고른 {playlistCandidates.length}곡도 함께 담기
                    </strong>
                    <small>체크를 해제하면 빈 플레이리스트로 만들어요.</small>
                  </span>
                </label>
              ) : (
                <div className="empty-playlist-note">
                  <ListMusic size={25} />
                  <p>
                    아직 비어 있어도 괜찮아요.
                    <br />
                    만든 뒤 곡마다 + 버튼으로 음악을 더해 보세요.
                  </p>
                </div>
              )}
              {playlistIncludeTracks && playlistCandidates.length > 0 && (
                <div className="playlist-preview">
                  {playlistCandidates.slice(0, 3).map((track) => (
                    <div key={track.id}>
                      <Cover track={track} />
                      <span>
                        <strong>{track.title}</strong>
                        <small>{track.artist}</small>
                      </span>
                      <span>{formatTime(track.duration)}</span>
                    </div>
                  ))}
                  {playlistCandidates.length > 3 && (
                    <p>외 {playlistCandidates.length - 3}곡</p>
                  )}
                </div>
              )}
              <button
                className="primary full-width"
                disabled={!playlistName.trim() || playlistSaving}
              >
                {playlistSaving ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Plus size={16} />
                )}{" "}
                {playlistIncludeTracks && playlistCandidates.length
                  ? `${playlistCandidates.length}곡으로 만들기`
                  : "빈 플레이리스트 만들기"}
              </button>
            </form>
          )}
        </Dialog>
      )}
      {modal === "about" && (
        <Dialog
          title="내 음악을 위한 작은 공간"
          eyebrow="HELLO, MYTUNES"
          close={closeModal}
        >
          <p className="dialog-description">
            mytunes는 백엔드나 계정 없이 동작하는 음악 라이브러리입니다. 로컬
            파일, 태그, 플레이리스트는 브라우저의 IndexedDB에 저장됩니다.
          </p>
          <div className="about-feature">
            <FolderOpen size={20} />
            <div>
              <strong>다시 와도, 그대로</strong>
              <p>
                같은 브라우저와 주소로 접속하면 음악을 다시 만날 수 있어요.
                브라우저 데이터 삭제·시크릿 모드 종료 시에는 음악도 사라질 수
                있으니 원본 파일은 보관해 주세요.
              </p>
            </div>
          </div>
          <div className="about-feature">
            <Activity size={20} />
            <div>
              <strong>나만의 리듬 찾기</strong>
              <p>
                BPM은 40–240 범위의 파일 태그를 우선 사용하고, 태그가 없거나
                비정상 범위이면 최대 2분의 음악을 직접 분석합니다. ≈ 표시는
                추정값이며, 실제 템포와 다를 수 있어 직접 편집할 수 있어요.
                100MB 초과 파일은 자동 분석을 생략합니다.
              </p>
            </div>
          </div>
          <div className="about-feature">
            <Link2 size={20} />
            <div>
              <strong>링크는 음악 서버에서 직접</strong>
              <p>
                음악 링크는 재생할 때 인터넷 연결과 유효한 주소가 필요합니다.
                CORS를 허용한 서버만 태그 분석을 지원합니다.
              </p>
            </div>
          </div>
          <details className="font-credits">
            <summary>사용한 글꼴과 라이선스</summary>
            <p>
              SUIT · SUNN / Manrope · Manrope Project Authors / DM Sans · DM
              Sans Project Authors
            </p>
            <a
              href={`${import.meta.env.BASE_URL}fonts/NOTICE.txt`}
              target="_blank"
              rel="noreferrer"
            >
              글꼴 출처 및 라이선스 보기
            </a>
          </details>
          <div className="storage-usage">
            <span className="status-dot" />
            로컬 라이브러리{storageUsage && <span>{storageUsage}</span>}
          </div>
        </Dialog>
      )}
      {editing && (
        <Dialog title="음악의 디테일" eyebrow="TRACK DETAILS" close={closeEdit}>
          <form
            key={`${editing.id}-${editRevision}`}
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const bpmString = String(data.get("bpm")).trim();
              const yearString = String(data.get("year")).trim();
              const bpm = bpmString ? Number(bpmString) : undefined;
              const stored =
                tracksRef.current.find((t) => t.id === editing.id) ?? editing;
              const baseline =
                resetMetadataDraft?.id === editing.id
                  ? resetMetadataDraft.info
                  : undefined;
              const latest = baseline
                ? restoreTrackInfo(stored, baseline)
                : stored;
              const bpmChanged = bpm !== editing.bpm;
              const updated = {
                ...latest,
                title: String(data.get("title")).trim(),
                artist:
                  String(data.get("artist")).trim() || "알 수 없는 아티스트",
                album: String(data.get("album")).trim(),
                genre: String(data.get("genre")).trim(),
                tags: normalizeTags(String(data.get("tags") ?? "")),
                year: yearString ? Number(yearString) : undefined,
                bpm: bpmChanged ? bpm : latest.bpm,
                bpmSource: bpmChanged
                  ? bpm
                    ? ("manual" as const)
                    : undefined
                  : latest.bpmSource,
                bpmRepairPending: bpmChanged ? false : latest.bpmRepairPending,
              };
              if (await saveTrack(updated)) {
                setEditing(null);
                notify("음악 정보를 저장했어요.");
              }
            }}
          >
            <div className="edit-track-summary">
              <Cover track={editing} />
              <div>
                <strong>{editing.title}</strong>
                <span>
                  {editing.source === "url"
                    ? "음악 링크"
                    : editing.source === "demo"
                      ? "데모 음악"
                      : "로컬 파일"}{" "}
                  · {editing.format} · {formatTime(editing.duration)} ·{" "}
                  {getPlayCount(editing)}회 재생
                </span>
                {editing.size > 0 && (
                  <small>{(editing.size / 1024 / 1024).toFixed(1)} MB</small>
                )}
              </div>
            </div>
            <div className="lyrics-detail-status">
              <TrackAnnotations
                track={
                  tracks.find((track) => track.id === editing.id) ?? editing
                }
                loading={
                  lyricsLoadingId === editing.id ||
                  lyricsRequests.current.has(editing.id)
                }
                onCheck={() => void loadTrackLyrics(editing)}
              />
            </div>
            <div className="form-grid">
              <label className="form-label">
                곡 제목
                <input
                  name="title"
                  defaultValue={editing.title}
                  required
                  maxLength={300}
                />
              </label>
              <label className="form-label">
                아티스트
                <input
                  name="artist"
                  defaultValue={editing.artist}
                  maxLength={300}
                />
              </label>
              <label className="form-label">
                앨범
                <input
                  name="album"
                  defaultValue={editing.album}
                  maxLength={300}
                />
              </label>
              <label className="form-label">
                장르
                <input
                  name="genre"
                  defaultValue={editing.genre}
                  maxLength={100}
                />
              </label>
              <div className="form-label tag-field">
                <label htmlFor="edit-track-tags">
                  내 태그<span>쉼표로 구분</span>
                </label>
                <TagInput
                  id="edit-track-tags"
                  options={tagSuggestions}
                  name="tags"
                  defaultValue={(editing.tags ?? []).join(", ")}
                  placeholder="예: 드라이브, 잔잔한, 운동"
                  maxLength={1000}
                />
              </div>
              <label className="form-label">
                BPM{" "}
                <span>
                  {editing.bpmSource === "analysis"
                    ? "자동 추정"
                    : editing.bpmSource === "tag"
                      ? "파일 태그"
                      : "직접 입력"}
                </span>
                <input
                  type="number"
                  name="bpm"
                  defaultValue={editing.bpm || ""}
                  min="1"
                  max="999"
                  step="1"
                  placeholder="미확인"
                />
              </label>
              <label className="form-label">
                발매 연도
                <input
                  type="number"
                  name="year"
                  defaultValue={editing.year || ""}
                  min="1000"
                  max="2999"
                  step="1"
                  placeholder="미확인"
                />
              </label>
            </div>
            {editing.note && (
              <div className="info-callout compact">
                <Info size={16} />
                <p>{editing.note}</p>
              </div>
            )}
            {editing.url && (
              <a
                className="source-link"
                href={editing.url}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} />
                음악 원본 링크 열기
              </a>
            )}
            <p className="edit-hint">
              변경한 정보는 이 라이브러리에 저장됩니다.
            </p>
            <div className="metadata-reset">
              <button
                type="button"
                className="secondary"
                disabled={resettingTrackId === editing.id}
                onClick={async () => {
                  if (resettingTrackId) return;
                  const id = editing.id;
                  const session = editSession.current;
                  setResettingTrackId(id);
                  try {
                    const info = await readInitialTrackInfo(
                      tracksRef.current.find((track) => track.id === id) ??
                        editing,
                    );
                    if (session !== editSession.current) return;
                    setEditing((previous) =>
                      previous?.id === id
                        ? restoreTrackInfo(previous, info)
                        : previous,
                    );
                    setResetMetadataDraft({ id, info });
                    setEditRevision((version) => version + 1);
                    notify(
                      "처음 분석 정보로 되돌렸어요. 저장하기를 누르면 적용됩니다.",
                    );
                  } catch (error) {
                    notify(
                      error instanceof Error
                        ? error.message
                        : "원본 정보를 복원하지 못했습니다.",
                    );
                  } finally {
                    setResettingTrackId(undefined);
                  }
                }}
              >
                {resettingTrackId === editing.id ? (
                  <LoaderCircle size={14} className="spin" />
                ) : (
                  <RefreshCw size={14} />
                )}
                초기화
              </button>
              <p>
                제목·아티스트·앨범·장르·연도·BPM을 처음 분석한 값으로 되돌려요.
                내 태그·좋아요·재생횟수·플레이리스트는 유지해요.
              </p>
            </div>
            <div className="play-count-reset">
              <button
                type="button"
                className="secondary"
                disabled={historySaving}
                onClick={() =>
                  void manageListeningHistory("reset", [editing.id])
                }
              >
                <RefreshCw size={14} />
                재생횟수 초기화
              </button>
              <span>재생횟수만 0으로 바꾸며, 최근 재생 기록은 유지해요.</span>
            </div>
            <button
              type="button"
              className="secondary edit-add-playlist"
              onClick={() => openPlaylistComposer([editing.id])}
            >
              <ListPlus size={16} />
              플레이리스트에 추가
            </button>
            <div className="dialog-actions">
              <button
                type="button"
                className="danger-button"
                onClick={() => void removeTrack(editing)}
              >
                <Trash2 size={16} />
                라이브러리에서 삭제
              </button>
              <button
                className="primary"
                disabled={resettingTrackId === editing.id}
              >
                <Check size={16} />
                저장하기
              </button>
            </div>
          </form>
        </Dialog>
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
