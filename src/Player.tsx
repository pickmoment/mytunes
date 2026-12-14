import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  ListMusic,
  MapPinPlus,
  PictureInPicture2,
  PanelBottom,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import type { Track, TrackMarker } from "./types";
import type { ThemeId } from "./theme";
import type { Playback } from "./usePlayback";
import { useAudioPosition } from "./useAudioPosition";
import { useCoverColors } from "./useCoverColors";
import { Cover, IconButton } from "./ui";
import { formatTime } from "./library";
import LyricsIcon from "./LyricsIcon";
import PlaybackSpeed from "./PlaybackSpeed";
import PlaybackPosition from "./PlaybackPosition";
import MarkerControls from "./MarkerControls";
import { adjacentMarker, trackMarkers } from "./markers";
import PlayerWaveform from "./PlayerWaveform";
import LocalFileAccessDialog from "./LocalFileAccessDialog";
import type { YouTubePlayerControls } from "./YouTubePlayer";
const YouTubePlayer = lazy(() => import("./YouTubePlayer"));

function markerTitleAt(markers: TrackMarker[], position: number) {
  const nextIndex = markers.findIndex(marker => marker.time > position);
  const index = (nextIndex === -1 ? markers.length : nextIndex) - 1;
  const marker = markers[index];
  return marker ? marker.title?.trim() || `${index + 1}번 마커` : undefined;
}

function PlaybackSlider({ trackId, position, duration, markers, onSeek }: {
  trackId?: string;
  position: number;
  duration: number;
  markers: TrackMarker[];
  onSeek: (time: number) => void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const [hover, setHover] = useState<{ trackId: string; fraction: number }>();
  const canSeek = !!trackId && duration > 0;
  const sliderPosition = canSeek ? Math.max(0, Math.min(position, duration)) : 0;
  const hoveredFraction = hover?.trackId === trackId ? hover?.fraction : undefined;
  const hoverTitle = canSeek && hoveredFraction !== undefined ? markerTitleAt(markers, hoveredFraction * duration) : undefined;
  const hoverPercent = `${(hoveredFraction ?? 0) * 100}%`;
  const hidePreview = () => setHover(undefined);

  return <div className="progress-slider"
    onPointerMove={event => {
      if (event.pointerType !== "mouse" || event.buttons || !canSeek || !markers.length) return;
      const bounds = rail.current?.getBoundingClientRect();
      if (bounds && bounds.width > 0) {
        const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
        setHover({ trackId, fraction });
      }
    }}
    onPointerDown={hidePreview} onPointerLeave={hidePreview} onPointerCancel={hidePreview}
  >
    <div className="progress-track" ref={rail}>
      <span className="progress-fill" style={{ width: `${canSeek ? (sliderPosition / duration) * 100 : 0}%` }} />
      {canSeek && markers.filter(marker => marker.time <= duration).map(marker => (
        <span className="progress-marker" key={marker.id} style={{ left: `${(marker.time / duration) * 100}%` }} />
      ))}
      {hoverTitle && <span id={tooltipId} role="tooltip" className="progress-marker-tooltip"
        style={{ left: hoverPercent, transform: `translateX(-${hoverPercent})` }}>{hoverTitle}</span>}
    </div>
    <input aria-label="재생 위치" aria-describedby={hoverTitle ? tooltipId : undefined}
      title={hoverTitle ? undefined : "←/→ · 5초 이동"} type="range" min="0" max={canSeek ? duration : 1}
      step="0.1" value={sliderPosition} onChange={event => onSeek(Number(event.target.value))} disabled={!canSeek} />
  </div>;
}

interface PlayerProps {
  playback: Playback;
  current?: Track;
  theme: ThemeId;
  hasResults: boolean;
  libraryActions?: boolean;
  lyricsOpen: boolean;
  queueOpen: boolean;
  onFavorite: (track: Track) => void;
  onReconnectFolder: () => void;
  onAddMarker: (id: string, time: number) => Promise<boolean>;
  onDeleteMarker: (id: string, markerId: string) => Promise<boolean>;
  onRenameMarker: (id: string, markerId: string, title: string) => Promise<boolean>;
  setLyricsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setQueueOpen: React.Dispatch<React.SetStateAction<boolean>>;
}
export default function Player({
  playback,
  current,
  theme,
  hasResults,
  libraryActions = true,
  lyricsOpen,
  queueOpen,
  onFavorite,
  onReconnectFolder,
  onAddMarker,
  onDeleteMarker,
  onRenameMarker,
  setLyricsOpen,
  setQueueOpen,
}: PlayerProps) {
  const {
    audioRef,
    getAudioElement,
    getMediaElement,
    youtube,
    playing,
    shuffle,
    setShuffle,
    next,
    togglePlayback,
    repeat,
    setRepeat,
    playbackRate,
    setPlaybackRate,
    sleepDeadline,
    sleepSeconds,
    setSleepTimer,
    segmentLoop,
    applySegmentLoop,
    clearSegmentLoop,
    duration,
    volume,
    setVolume,
    muted,
    setMuted,
    seekTo,
  } = playback;
  const youtubeDockTarget = useRef<HTMLDivElement>(null);
  const youtubeControls = useRef<YouTubePlayerControls | null>(null);
  const [youtubeDocked, setYoutubeDocked] = useState(true);
  const [markerSaving, setMarkerSaving] = useState(false);
  const markerBusy = useRef(false);
  const position = useAudioPosition(getMediaElement);
  const coverColors = useCoverColors(current, theme);
  const canSeek = !!current && Number.isFinite(duration) && duration > 0;
  const markers = trackMarkers(current);
  const mediaMatchesTrack = !!current && getMediaElement()?.dataset.trackId === current.id;
  const markerTitle = mediaMatchesTrack ? markerTitleAt(markers, position) : undefined;
  const defaultPageTitle = useRef("");
  const trackTitle = current?.title.trim();
  const nowPlayingTitle = trackTitle ? `${markerTitle ? `${markerTitle} · ` : ""}${trackTitle} — mytunes` : undefined;
  useEffect(() => {
    const initialTitle = document.title;
    defaultPageTitle.current = initialTitle;
    return () => { document.title = initialTitle; };
  }, []);
  useEffect(() => {
    document.title = nowPlayingTitle ?? defaultPageTitle.current;
  }, [nowPlayingTitle]);

  const previousMarker = adjacentMarker(markers, position, -1);
  const followingMarker = adjacentMarker(markers, position, 1);
  const canMoveToMarker = libraryActions && canSeek && mediaMatchesTrack;
  return (
    <>
      {youtube && current?.source === "youtube" && (
        <Suspense fallback={null}><YouTubePlayer
          media={youtube.media}
          videoId={youtube.videoId}
          title={current.title}
          dockTarget={youtubeDockTarget}
          controlsRef={youtubeControls}
          onDockChange={setYoutubeDocked}
          onStop={() => playback.removeFromQueue(current.id)}
        /></Suspense>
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
            {markerTitle && <span className="player-current-marker" title={markerTitle}>
              <Flag aria-hidden="true" />{markerTitle}
            </span>}
          </div>
          {current && libraryActions && (
            <IconButton
              label={
                current.favorite ? "현재 곡 좋아요 취소" : "현재 곡 좋아요"
              }
              className={current.favorite ? "liked" : ""}
              onClick={() => onFavorite(current)}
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
                if (position > 3) seekTo(0);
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
              disabled={!current && !hasResults}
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
            <div className="playback-marker-controls">
              <IconButton label="현재 위치에 마커 추가" title="현재 위치에 마커 추가 · M" className="quick-marker" disabled={!current || !libraryActions || markerSaving} onClick={async () => {
                const media = getMediaElement();
                if (!current || media?.dataset.trackId !== current.id || markerBusy.current) return;
                markerBusy.current = true; setMarkerSaving(true);
                try { await onAddMarker(current.id, media.currentTime); }
                finally { markerBusy.current = false; setMarkerSaving(false); }
              }}><MapPinPlus size={16} /></IconButton>
              <div className="quick-marker-navigation" role="group" aria-label="마커 이동">
                <IconButton label="이전 마커" title="이전 마커 · Z" disabled={!canMoveToMarker || !previousMarker || previousMarker.time > duration}
                  onClick={() => playback.moveToMarker(-1)}><ChevronLeft size={15} /></IconButton>
                <IconButton label="다음 마커" title="다음 마커 · X" disabled={!canMoveToMarker || !followingMarker || followingMarker.time > duration}
                  onClick={() => playback.moveToMarker(1)}><ChevronRight size={15} /></IconButton>
              </div>
            </div>
          </div>
          <div className="progress-control">
            <PlaybackSpeed
              youtube={current?.source === "youtube"}
              rate={playbackRate}
              onChange={setPlaybackRate}
              sleepActive={!!sleepDeadline}
              sleepSeconds={sleepSeconds}
              onSleep={setSleepTimer}
              loop={segmentLoop}
              onLoop={applySegmentLoop}
              onClearLoop={() => {
                clearSegmentLoop();
              }}
              trackId={current?.id}
              duration={duration}
              markers={markers}
              getPosition={() => getMediaElement()?.currentTime ?? 0}
            />
            {libraryActions && <MarkerControls key={`markers:${current?.id ?? "none"}`} track={current} position={position}
              getPosition={() => getMediaElement()?.dataset.trackId === current?.id ? getMediaElement()?.currentTime ?? null : null}
              onSeek={playback.seekToMarker} onMove={playback.moveToMarker}
              onAdd={onAddMarker} onDelete={onDeleteMarker} onRename={onRenameMarker} />}
            <PlaybackPosition key={`position:${current?.id ?? "none"}`} position={position} duration={duration} disabled={!current}
              getPosition={() => getMediaElement()?.currentTime ?? 0} onSeek={seekTo} />
            <PlaybackSlider trackId={current?.id} position={position} duration={canSeek ? duration : 0} markers={markers} onSeek={seekTo} />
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
              title="↑/↓ · 음량 5% 조절"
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
          {current?.source === "youtube" ? <IconButton
            label={youtubeDocked ? "영상을 밖으로 꺼내기" : "영상을 파형 영역에 배치"}
            aria-pressed={youtubeDocked}
            onClick={() => youtubeControls.current?.toggleDock()}
          >{youtubeDocked ? <PictureInPicture2 size={19} /> : <PanelBottom size={19} />}</IconButton> : <IconButton
            label="가사 보기"
            className={`lyrics-toggle ${lyricsOpen ? "enabled" : ""}`}
            aria-pressed={lyricsOpen}
            onClick={() => {
              setLyricsOpen((value) => !value);
              setQueueOpen(false);
            }}
          >
            <LyricsIcon size={21} />
          </IconButton>}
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
        {current?.source === "youtube" ? (
          <div ref={youtubeDockTarget} className="player-design-zone youtube-unavailable">YouTube 영상<br />파형·자동 BPM 분석 미지원</div>
        ) : <PlayerWaveform
          track={current}
          playing={playing}
          position={position}
          volume={volume}
          muted={muted}
          audio={getAudioElement}
        />}
      </footer>
      {playback.localFileAccess && <LocalFileAccessDialog
        key={`${playback.localFileAccess.trackId}:${playback.localFileAccess.error.reason}`}
        error={playback.localFileAccess.error}
        onAllow={playback.grantLocalFileAccess}
        onReconnect={onReconnectFolder}
        close={playback.dismissLocalFileAccess}
      />}
      <audio ref={audioRef} {...playback.audioEvents} />
    </>
  );
}
