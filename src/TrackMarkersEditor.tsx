import { useEffect, useRef, useState, type Dispatch, type MouseEventHandler, type SetStateAction } from "react";
import { Flag, MapPinPlus, Plus, Search, Trash2 } from "lucide-react";
import type { Track, TrackMarker } from "./types";
import { MAX_MARKERS, MAX_MARKER_TITLE_LENGTH, importMarkerText, markerTitleSearch } from "./markers";
import { parseVideoTime } from "./youtube-segments";
import { Dialog } from "./ui";
import "./markers.css";

export type MarkerRow = { id: string; title: string; time: string };
const markerSeconds = new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 20 });
function markerInputTime(time: number): string {
  if (!Number.isFinite(time) || time < 0) return String(time);
  const [whole, fraction] = markerSeconds.format(time).split(".");
  const seconds = Number(whole);
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, "0")).join(":");
  return fraction ? `${clock}.${fraction}` : clock;
}
export function markerRowsFor(track: Track): MarkerRow[] {
  return [...(track.markers ?? [])].sort((a, b) => a.time - b.time)
    .map(marker => ({ ...marker, title: marker.title ?? "", time: markerInputTime(marker.time) }));
}
export function markersFromRows(rows: MarkerRow[]): TrackMarker[] {
  return rows.map(row => ({ id: row.id, title: row.title.trim() || undefined, time: parseVideoTime(row.time) ?? NaN }));
}

export function MarkerTextImportDialog({ track, rows, setRows, close, notify }: {
  track: Track;
  rows: MarkerRow[];
  setRows: Dispatch<SetStateAction<MarkerRow[]>>;
  close: () => void;
  notify: (message: string) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { input.current?.focus(); }, []);

  return <Dialog title="텍스트에서 마커 가져오기" close={close}>
    <form className="marker-text-import" onSubmit={event => {
      event.preventDefault();
      if (!text.trim()) return;
      try {
        const combined = importMarkerText(track, markersFromRows(rows), text);
        const added = combined.length - rows.length;
        if (added) {
          const existingRows = new Map(rows.map(row => [row.id, row]));
          setRows(combined.map(marker => existingRows.get(marker.id) ?? {
            id: marker.id, title: marker.title ?? "", time: markerInputTime(marker.time),
          }));
        }
        close();
        notify(added ? `마커 ${added}개를 편집 목록에 추가했어요.` : "텍스트의 모든 시점에 이미 마커가 있어요.");
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "텍스트에서 마커를 가져오지 못했어요.");
      }
    }}>
      <label>
        타임스탬프와 이름
        <textarea ref={input} rows={6} value={text} placeholder={"00:00:01 첫 번째 곡\n00:04:03 두 번째 곡"} onChange={event => { setText(event.target.value); setError(""); }} />
      </label>
      <p className="edit-hint">타임스탬프와 제목을 붙여넣으면 새 시점만 마커 목록에 추가해요.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={close}>취소</button>
        <button type="submit" className="primary" disabled={!text.trim()}>마커 추출</button>
      </div>
    </form>
  </Dialog>;
}

export default function TrackMarkersEditor({ track, rows, setRows, onOpenImport, disabled, getPosition, onSeek }: {
  track: Track;
  rows: MarkerRow[];
  setRows: Dispatch<SetStateAction<MarkerRow[]>>;
  onOpenImport: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  getPosition?: () => number | null;
  onSeek?: (time: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [focusedRowId, setFocusedRowId] = useState<string>();
  const markers = markersFromRows(rows);
  const matchesTitle = markerTitleSearch(query);
  const visibleRows = rows.flatMap((row, index) => row.id === focusedRowId || matchesTitle(row.title) ? [{ row, index }] : []);
  function add(time?: number) {
    if (rows.length >= MAX_MARKERS) return;
    setQuery("");
    setRows(previous => [...previous, { id: crypto.randomUUID(), title: "", time: time === undefined ? "" : markerInputTime(time) }]);
  }
  return <details className="track-markers" open>
    <summary><Flag size={14} />마커 관리{rows.length > 0 ? ` (${rows.length}개)` : ""}</summary>
    <p>시간만 입력하거나 원하는 시점에 이름을 붙이세요. 초, 분:초, 시:분:초를 사용할 수 있어요.{track.youtubeStart !== undefined && " 이 구간 곡의 시작이 0초입니다."}</p>
    <fieldset disabled={disabled} onKeyDown={event => {
      if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); event.stopPropagation(); }
    }}>
      {rows.length > 0 && <label className="search-box marker-search"><Search size={14} aria-hidden="true" />
        <input type="search" aria-label="마커 이름 검색" placeholder="마커 이름 검색" value={query} onChange={event => setQuery(event.target.value)} />
      </label>}
      {!rows.length && <p className="marker-empty">아직 마커가 없어요.</p>}
      {rows.length > 0 && !visibleRows.length && <p className="marker-empty" role="status">일치하는 마커가 없어요.</p>}
      {visibleRows.map(({ row, index }) => <div className="marker-edit-row" key={row.id}
        onFocus={() => setFocusedRowId(row.id)} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocusedRowId(undefined);
        }}>
        <label>이름(선택)<input aria-label={`${index + 1}번 마커 이름`} maxLength={MAX_MARKER_TITLE_LENGTH} placeholder="이름 없이 저장 가능" value={row.title} onChange={event => {
          setRows(previous => previous.map(item => item.id === row.id ? { ...item, title: event.target.value } : item));
        }} /></label>
        <label>시간<input aria-label={`${index + 1}번 마커 시간`} value={row.time} placeholder="00:01:23.5" onChange={event => {
          setRows(previous => previous.map(item => item.id === row.id ? { ...item, time: event.target.value } : item));
        }} /></label>
        <button type="button" className="icon-button" aria-label={`${index + 1}번 마커로 이동`} disabled={!onSeek || !Number.isFinite(markers[index].time) || markers[index].time < 0 || (track.duration > 0 && markers[index].time > track.duration)} onClick={() => onSeek?.(markers[index].time)}><Flag size={14} /></button>
        <button type="button" className="icon-button" aria-label={`${index + 1}번 마커 삭제`} onClick={() => {
          setRows(previous => previous.filter(item => item.id !== row.id));
        }}><Trash2 size={14} /></button>
      </div>)}
      <div className="marker-editor-actions">
        <button type="button" className="secondary" disabled={rows.length >= MAX_MARKERS} onClick={() => add()}><Plus size={14} />마커 추가</button>
        {getPosition && <button type="button" className="secondary" disabled={rows.length >= MAX_MARKERS} onClick={() => {
          const time = getPosition();
          if (time !== null) add(time);
        }}><MapPinPlus size={14} />현재 위치 추가</button>}
        <div className="editor-import-actions">
          <button type="button" className="secondary" aria-haspopup="dialog" onClick={onOpenImport}>텍스트에서 마커 가져오기</button>
          <button type="button" className="secondary" disabled={!rows.length} onClick={() => { setRows([]); setQuery(""); }}>마커 초기화</button>
        </div>
      </div>
    </fieldset>
  </details>;
}
