import { useCallback, useEffect, useRef, useState } from "react";
import { useAudioPosition } from "./useAudioPosition";
import type { CSSProperties } from "react";
import {
  AudioLines,
  ChevronDown,
  LoaderCircle,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import LyricsIcon from "./LyricsIcon";
import type { LyricLine, Track } from "./types";
import { activeLyricIndex } from "./lyrics";
import { formatTime } from "./library";
const EMPTY_LINES: LyricLine[] = [];
const PREFERENCES_KEY = "mytunes-lyrics-settings";
const defaults = {
  size: 17,
  weight: 500,
  lineHeight: 1.85,
  plainFollow: false,
};
function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "null");
    const number = (
      value: unknown,
      fallback: number,
      min: number,
      max: number,
    ) =>
      typeof value === "number" && Number.isFinite(value)
        ? Math.min(max, Math.max(min, value))
        : fallback;
    return {
      size: number(saved?.size, defaults.size, 12, 32),
      weight: number(saved?.weight, defaults.weight, 300, 900),
      lineHeight: number(saved?.lineHeight, defaults.lineHeight, 1.3, 2.8),
      plainFollow: saved?.plainFollow === true,
    };
  } catch {
    return defaults;
  }
}
export default function LyricsPanel({
  track,
  audio,
  loading,
  onClose,
  onRetry,
  onSeek,
}: {
  track?: Track;
  audio: HTMLAudioElement | null;
  loading: boolean;
  onClose: () => void;
  onRetry: () => void;
  onSeek: (time: number) => void;
}) {
  const getAudio = useCallback(() => audio, [audio]);
  const position = useAudioPosition(getAudio);
  const [follow, setFollow] = useState(true);
  const [preferences, setPreferences] = useState(readPreferences);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {}
  }, [preferences]);
  const scroll = useRef<HTMLDivElement>(null);
  const lyrics = track?.lyrics;
  const timedLines = lyrics?.lines ?? EMPTY_LINES;
  const [highlight, setHighlight] = useState({
    lines: timedLines,
    index: activeLyricIndex(timedLines, position),
  });
  const index =
    audio && highlight.lines === timedLines
      ? highlight.index
      : activeLyricIndex(timedLines, position);
  const synced = timedLines.length > 0;
  useEffect(() => {
    const lines = timedLines;
    if (!audio || !lines?.length) return;
    let frame = 0;
    const update = () => {
      const next = activeLyricIndex(lines, audio.currentTime);
      setHighlight((previous) =>
        previous.lines === lines && previous.index === next
          ? previous
          : { lines, index: next },
      );
    };
    const tick = () => {
      update();
      if (!audio.paused && !audio.ended) frame = requestAnimationFrame(tick);
    };
    const refresh = () => {
      cancelAnimationFrame(frame);
      tick();
    };
    const events = [
      "playing",
      "pause",
      "ended",
      "seeking",
      "seeked",
      "timeupdate",
    ];
    events.forEach((event) => audio.addEventListener(event, refresh));
    refresh();
    return () => {
      cancelAnimationFrame(frame);
      events.forEach((event) => audio.removeEventListener(event, refresh));
    };
  }, [audio, timedLines, track?.id]);
  useEffect(() => {
    const container = scroll.current;
    if (!follow || !container || !synced) return;
    const active = container.querySelector<HTMLElement>(
      '[aria-current="true"]',
    );
    const top = active
      ? Math.max(
          0,
          active.offsetTop -
            container.clientHeight * 0.4 +
            active.clientHeight / 2,
        )
      : 0;
    container.scrollTo({
      top,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [
    index,
    follow,
    track?.id,
    synced,
    loading,
    lyrics?.lines,
    preferences,
    settingsOpen,
  ]);
  useEffect(() => {
    const container = scroll.current;
    if (
      !container ||
      !audio ||
      synced ||
      loading ||
      !lyrics ||
      !preferences.plainFollow
    )
      return;
    let frame = 0;
    const update = () => {
      const duration = Number.isFinite(audio.duration)
        ? audio.duration
        : (track?.duration ?? 0);
      const ratio =
        duration > 0
          ? Math.min(1, Math.max(0, audio.currentTime / duration))
          : 0;
      container.scrollTop =
        ratio * Math.max(0, container.scrollHeight - container.clientHeight);
    };
    const tick = () => {
      update();
      if (!audio.paused && !audio.ended) frame = requestAnimationFrame(tick);
    };
    const refresh = () => {
      cancelAnimationFrame(frame);
      tick();
    };
    const events = [
      "playing",
      "pause",
      "ended",
      "seeking",
      "seeked",
      "timeupdate",
      "loadedmetadata",
    ];
    events.forEach((event) => audio.addEventListener(event, refresh));
    const observer = new ResizeObserver(update);
    observer.observe(container);
    if (container.firstElementChild)
      observer.observe(container.firstElementChild);
    refresh();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      events.forEach((event) => audio.removeEventListener(event, refresh));
    };
  }, [
    audio,
    synced,
    loading,
    lyrics,
    preferences,
    settingsOpen,
    track?.id,
    track?.duration,
  ]);
  return (
    <aside
      className="queue-panel lyrics-panel"
      aria-label="내장 가사"
      style={
        {
          "--lyrics-font-size": `${preferences.size}px`,
          "--lyrics-font-weight": preferences.weight,
          "--lyrics-active-weight": Math.min(900, preferences.weight + 100),
          "--lyrics-line-height": preferences.lineHeight,
        } as CSSProperties
      }
    >
      <div className="queue-heading">
        <div>
          <span className="eyebrow">WORDS IN YOUR MUSIC</span>
          <h2>음악 속의 이야기</h2>
        </div>
        <div className="lyrics-heading-actions">
          <button
            className="icon-button"
            aria-label="가사 표시 설정"
            aria-expanded={settingsOpen}
            aria-controls="lyrics-display-settings"
            onClick={() => setSettingsOpen((value) => !value)}
          >
            <SlidersHorizontal size={17} />
          </button>
          <button
            className="icon-button"
            aria-label="가사 닫기"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>
      </div>
      {settingsOpen && (
        <div
          className="lyrics-display-settings"
          id="lyrics-display-settings"
          role="group"
          aria-label="가사 표시 설정"
        >
          <label>
            글자 크기 <output>{preferences.size}px</output>
            <input
              type="range"
              aria-label="가사 글자 크기"
              min="12"
              max="32"
              step="1"
              value={preferences.size}
              onChange={(event) =>
                setPreferences((previous) => ({
                  ...previous,
                  size: Number(event.target.value),
                }))
              }
            />
          </label>
          <label>
            글자 두께 <output>{preferences.weight}</output>
            <input
              type="range"
              aria-label="가사 글자 두께"
              min="300"
              max="900"
              step="100"
              value={preferences.weight}
              onChange={(event) =>
                setPreferences((previous) => ({
                  ...previous,
                  weight: Number(event.target.value),
                }))
              }
            />
          </label>
          <label>
            줄 간격{" "}
            <output>{Number(preferences.lineHeight.toFixed(2))}배</output>
            <input
              type="range"
              aria-label="가사 줄 간격"
              min="1.3"
              max="2.8"
              step="0.05"
              value={preferences.lineHeight}
              onChange={(event) =>
                setPreferences((previous) => ({
                  ...previous,
                  lineHeight: Number(event.target.value),
                }))
              }
            />
          </label>
          <button
            className="lyrics-display-reset"
            onClick={() =>
              setPreferences((previous) => ({
                ...defaults,
                plainFollow: previous.plainFollow,
              }))
            }
          >
            기본 글꼴 설정으로
          </button>
        </div>
      )}
      {track ? (
        <div className="lyrics-track">
          <span className="lyrics-track-icon">
            <AudioLines size={20} />
          </span>
          <div>
            <strong>{track.title}</strong>
            <span>{track.artist}</span>
          </div>
        </div>
      ) : null}
      {lyrics && (
        <div className="lyrics-sync-toolbar">
          <span>
            {synced ? "싱크 가사" : "일반 가사"} · {formatTime(position)}
          </span>
          <button
            aria-pressed={synced ? follow : preferences.plainFollow}
            onClick={() =>
              synced
                ? setFollow((value) => !value)
                : setPreferences((previous) => ({
                    ...previous,
                    plainFollow: !previous.plainFollow,
                  }))
            }
          >
            <ChevronDown size={13} />
            {synced
              ? follow
                ? "자동 따라가기 켜짐"
                : "자동 따라가기 꺼짐"
              : preferences.plainFollow
                ? "재생 비율 따라가기 켜짐"
                : "재생 비율 따라가기 꺼짐"}
          </button>
        </div>
      )}
      <div
        ref={scroll}
        className={`lyrics-scroll ${synced ? "is-synced" : ""}`}
      >
        {!track ? (
          <div className="lyrics-empty">
            <LyricsIcon size={30} />
            <h3>노래에 담긴 이야기를 만나 보세요</h3>
            <p>
              음악을 재생하면 파일에 포함된 가사를
              <br />
              이곳에서 볼 수 있어요.
            </p>
          </div>
        ) : loading ? (
          <div className="lyrics-empty" role="status">
            <LoaderCircle size={25} className="spin" />
            <p>파일에 담긴 가사를 읽고 있어요.</p>
          </div>
        ) : lyrics ? (
          synced ? (
            <div className="lyrics-lines">
              {timedLines.map((line, lineIndex) => (
                <button
                  key={`${line.time}-${lineIndex}`}
                  data-lyric-index={lineIndex}
                  aria-current={
                    line.time === timedLines[index]?.time ? "true" : undefined
                  }
                  aria-label={`${formatTime(line.time)} ${line.text || "간주"}`}
                  onClick={() => onSeek(line.time)}
                >
                  <small>{formatTime(line.time)}</small>
                  <span>{line.text || "♪"}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="lyrics-text">{lyrics.text}</p>
          )
        ) : (
          <div className="lyrics-empty">
            <LyricsIcon size={29} />
            <h3>
              {track.lyricsStatus === "unavailable"
                ? "가사를 읽지 못했어요"
                : "파일에 포함된 가사가 없어요"}
            </h3>
            <p>
              {track.lyricsStatus === "unavailable"
                ? "음악 서버의 접근 권한이나 파일을 확인해 주세요."
                : "가사 태그가 있는 음악 파일을 추가해 보세요."}
            </p>
            {track.lyricsStatus === "unavailable" && (
              <button className="secondary" onClick={onRetry}>
                <RefreshCw size={14} />
                다시 읽기
              </button>
            )}
          </div>
        )}
      </div>
      {lyrics && (
        <p className="lyrics-source">
          음악 파일에 포함된 가사
          {synced
            ? " · 구절을 누르면 해당 시점으로 이동해요."
            : preferences.plainFollow
              ? " · 곡의 재생 비율에 맞춘 대략적인 스크롤이에요."
              : ""}
        </p>
      )}
    </aside>
  );
}
