import { useMemo } from "react";
import type { ReactNode } from "react";
import {
  AudioLines,
  Ellipsis,
  ExternalLink,
  FileAudio,
  Headphones,
  Heart,
  Link2,
  ListPlus,
  LoaderCircle,
  Minus,
  Play,
} from "lucide-react";
import { Cover, IconButton } from "./ui";
import TrackAnnotations from "./TrackAnnotations";
import { formatTime, getPlayCount } from "./library";
import type { Track } from "./types";
import { trackColumns, type TrackColumnId } from "./useTrackColumns";

function PublishedDate({ timestamp }: { timestamp: number }) {
  const candidate = new Date(timestamp);
  const date = timestamp && Number.isFinite(candidate.getTime()) ? candidate : undefined;
  return <time dateTime={date?.toISOString()} title={date ? `공개 날짜 · ${date.toLocaleString("ko-KR")}` : "공개 날짜 미확인"}>
    {date ? date.toLocaleDateString("ko-KR") : "—"}
  </time>;
}

interface TrackCollectionProps {
  hiddenColumns?: readonly TrackColumnId[];
  layout: "list" | "grid";
  results: Track[];
  currentId?: string;
  playing: boolean;
  readOnly?: boolean;
  renderReadOnlyAction?: (track: Track) => ReactNode;
  selectedTrackIds?: string[];
  allVisibleSelected?: boolean;
  lyricsLoadingId?: string;
  lyricsRequests?: Set<string>;
  inPlaylist?: boolean;
  startTrack: (id: string, ids?: string[]) => Promise<void>;
  toggleTrackSelection?: (id: string) => void;
  toggleVisibleSelection?: () => void;
  loadTrackLyrics?: (track: Track) => Promise<void>;
  toggleFavorite?: (track: Track) => Promise<void>;
  openPlaylistComposer?: (ids: string[]) => void;
  removeFromCurrentPlaylist?: (ids: string[]) => Promise<void>;
  setEditing?: (track: Track) => void;
}
export default function TrackCollection({
  hiddenColumns = [],
  layout,
  results,
  currentId,
  playing,
  readOnly = false,
  renderReadOnlyAction,
  selectedTrackIds = [],
  allVisibleSelected = false,
  lyricsLoadingId,
  lyricsRequests = new Set<string>(),
  inPlaylist = false,
  startTrack,
  toggleTrackSelection,
  toggleVisibleSelection,
  loadTrackLyrics,
  toggleFavorite,
  openPlaylistComposer,
  removeFromCurrentPlaylist,
  setEditing,
}: TrackCollectionProps) {
  const selectedIds = useMemo(
    () => new Set(selectedTrackIds),
    [selectedTrackIds],
  );
  const resultIds = useMemo(() => results.map((track) => track.id), [results]);
  const selectable = !readOnly || !!toggleTrackSelection;
  const visible = (id: TrackColumnId) => !hiddenColumns.includes(id);
  const tableMinWidth = 360 + (inPlaylist ? 30 : 0) + trackColumns
    .filter(column => visible(column.id)).reduce((width, column) => width + column.width, 0);
  return layout === "list" ? (
    <div className={readOnly ? "track-table channel-track-table" : "track-table music-track-table"}
      tabIndex={readOnly ? undefined : 0} role={readOnly ? undefined : "region"}
      aria-label={readOnly ? undefined : "음악 목록"}>
      <table style={readOnly ? undefined : { minWidth: tableMinWidth }}>
        <thead>
          <tr>
            {selectable && <th className="selection-cell">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                ref={(element) => {
                  if (element)
                    element.indeterminate =
                      !allVisibleSelected &&
                      results.some((t) => selectedIds.has(t.id));
                }}
                onChange={toggleVisibleSelection}
                aria-label="현재 결과 전체 선택"
              />
            </th>}

            <th className="track-title-cell">{readOnly ? "영상 정보" : "곡 정보"}</th>
            {!readOnly && visible("album") && <th className="album-cell">앨범</th>}
            {!readOnly && visible("genre") && <th className="genre-cell">장르</th>}
            {!readOnly && visible("bpm") && <th className="bpm-cell">BPM</th>}
            {(readOnly || visible("source")) && <th className="source-cell">소스</th>}
            {!readOnly && visible("plays") && <th className="play-count-cell" scope="col">
              재생횟수
            </th>}
            {(readOnly || visible("duration")) && <th className="time-cell">
              <span className="sr-only">재생 시간</span>
              <Headphones size={14} />
            </th>}
            <th>
              <span className="sr-only">작업</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {results.map((t) => (
            <tr
              key={t.id}
              className={`${currentId === t.id ? "current-row" : ""} ${selectedIds.has(t.id) ? "selected-track-row" : ""}`}
              onDoubleClick={(event) => {
                if ((event.target as HTMLElement).closest("button,input,a"))
                  return;
                void startTrack(t.id, resultIds);
              }}
            >
              {selectable && <td
                className="selection-cell"
                onDoubleClick={(event) => event.stopPropagation()}
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(t.id)}
                  onChange={() => toggleTrackSelection?.(t.id)}
                  aria-label={`${t.title} 선택`}
                />
              </td>}

              <td>
                <div className="track-info">
                  <button
                    className="cover-button"
                    aria-label={`${t.title} 재생`}
                    onClick={() => void startTrack(t.id, resultIds)}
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
                      onClick={() => void startTrack(t.id, resultIds)}
                    >
                      <strong>{t.title}</strong>
                      {readOnly ? <span className="channel-credit"><span>{t.artist}</span><PublishedDate timestamp={t.addedAt} /></span> : <span>{t.artist}</span>}
                    </button>
                    <TrackAnnotations
                      showLyrics={false}
                      track={t}
                      loading={
                        lyricsLoadingId === t.id || lyricsRequests.has(t.id)
                      }
                      onCheck={() => void loadTrackLyrics?.(t)}
                    />
                  </div>
                </div>
              </td>
              {!readOnly && visible("album") && <td className="album-cell"><span className="cell-ellipsis">{t.album || "—"}</span></td>}
              {!readOnly && visible("genre") && <td className="genre-cell">
                {t.genre ? (
                  <span className="genre-tag">{t.genre}</span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>}
              {!readOnly && visible("bpm") && <td className="bpm-cell">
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
              </td>}
              {(readOnly || visible("source")) && <td className="source-cell">
                <span className="source-badge">
                  {["url", "youtube"].includes(t.source) ? (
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
              </td>}
              {!readOnly && visible("plays") && <td className="play-count-cell">
                <span
                  className="cell-ellipsis"
                  title={`${getPlayCount(t).toLocaleString("ko-KR")}회 재생`}
                >
                  {getPlayCount(t).toLocaleString("ko-KR")}
                </span>
              </td>}
              {(readOnly || visible("duration")) && <td className="time-cell">
                {t.duration ? formatTime(t.duration) : "—"}
              </td>}
              <td className="row-actions">
                {readOnly ? <>{renderReadOnlyAction?.(t)}<a href={t.url} target="_blank" rel="noreferrer" className="icon-button" aria-label={`${t.title} YouTube에서 열기`} title="YouTube에서 열기"><ExternalLink size={16} /></a></> : <>
                <IconButton
                  label={`${t.title} 플레이리스트에 추가`}
                  onClick={() => openPlaylistComposer?.([t.id])}
                >
                  <ListPlus size={16} />
                </IconButton>
                {inPlaylist && (
                  <IconButton
                    label={`${t.title} 이 플레이리스트에서 빼기`}
                    className="remove-playlist-track"
                    onClick={() => void removeFromCurrentPlaylist?.([t.id])}
                  >
                    <Minus size={15} />
                  </IconButton>
                )}
                <IconButton
                  label={`${t.title} ${t.favorite ? "좋아요 취소" : "좋아요"}`}
                  className={t.favorite ? "liked" : ""}
                  onClick={() => void toggleFavorite?.(t)}
                >
                  <Heart
                    size={16}
                    fill={t.favorite ? "currentColor" : "none"}
                  />
                </IconButton>
                <IconButton
                  label={`${t.title} 정보 및 편집`}
                  onClick={() => setEditing?.(t)}
                >
                  <Ellipsis size={18} />
                </IconButton></>}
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
          className={`track-card ${currentId === t.id ? "current-card" : ""} ${readOnly && selectedIds.has(t.id) ? "channel-selected-card" : ""}`}
        >
          <div className="card-art">
            <Cover track={t} />
            {selectable && <label className="card-selection">
              <input
                type="checkbox"
                checked={selectedIds.has(t.id)}
                onChange={() => toggleTrackSelection?.(t.id)}
                aria-label={`${t.title} 선택`}
              />
            </label>}
            <button
              className="card-play"
              aria-label={`${t.title} 재생`}
              onClick={() => void startTrack(t.id, resultIds)}
            >
              <Play size={21} fill="currentColor" />
            </button>
            {!readOnly && <IconButton
              label={`${t.title} ${t.favorite ? "좋아요 취소" : "좋아요"}`}
              className={`card-heart ${t.favorite ? "liked" : ""}`}
              onClick={() => void toggleFavorite?.(t)}
            >
              <Heart size={17} fill={t.favorite ? "currentColor" : "none"} />
            </IconButton>}
          </div>
          <button
            className="card-name"
            title="눌러서 재생"
            onClick={() => void startTrack(t.id, resultIds)}
          >
            <strong>{t.title}</strong>
            {readOnly ? <span className="channel-credit"><span>{t.artist}</span><PublishedDate timestamp={t.addedAt} /></span> : <span>{t.artist}</span>}
          </button>
          <TrackAnnotations
            showLyrics={false}
            track={t}
            loading={lyricsLoadingId === t.id || lyricsRequests.has(t.id)}
            onCheck={() => void loadTrackLyrics?.(t)}
          />
          <div className="card-meta">
            {readOnly ? <><span>{t.duration ? formatTime(t.duration) : "—"}</span>{renderReadOnlyAction?.(t)}<a href={t.url} target="_blank" rel="noreferrer" className="icon-button" aria-label={`${t.title} YouTube에서 열기`} title="YouTube에서 열기"><ExternalLink size={16} /></a></> : <>
            <span>
              {t.bpm
                ? `${t.bpmSource === "analysis" ? "≈ " : ""}${t.bpm} BPM`
                : "BPM 미확인"}
            </span>
            <span>{t.genre || t.format}</span>
            <IconButton
              label={`${t.title} 플레이리스트에 추가`}
              onClick={() => openPlaylistComposer?.([t.id])}
            >
              <ListPlus size={16} />
            </IconButton>
            {inPlaylist && (
              <IconButton
                label={`${t.title} 이 플레이리스트에서 빼기`}
                className="remove-playlist-track"
                onClick={() => void removeFromCurrentPlaylist?.([t.id])}
              >
                <Minus size={15} />
              </IconButton>
            )}
            <IconButton
              label={`${t.title} 정보 및 편집`}
              onClick={() => setEditing?.(t)}
            >
              <Ellipsis size={17} />
            </IconButton></>}
          </div>
        </article>
      ))}
    </div>
  );
}
