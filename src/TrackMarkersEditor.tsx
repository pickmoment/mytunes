import { useRef, useState } from "react";
import { Check, Flag, LoaderCircle, MapPinPlus, Plus, Trash2 } from "lucide-react";
import type { Track, TrackMarker } from "./types";
import { MAX_MARKERS, MAX_MARKER_TITLE_LENGTH, addSegmentStartMarkers, markerTime, validateMarkers } from "./markers";
import { parseVideoTime } from "./youtube-segments";
import "./markers.css";

type Row = { id: string; title: string; time: string };
export default function TrackMarkersEditor({ track, onSave, getPosition, onSeek }: {
  track: Track;
  onSave: (id: string, markers: TrackMarker[]) => Promise<boolean>;
  getPosition?: () => number | null;
  onSeek?: (time: number) => void;
}) {
  const initialMarkers = () => [...(track.markers ?? [])].sort((a, b) => a.time - b.time);
  const [rows, setRows] = useState<Row[]>(() => initialMarkers().map(marker => ({ ...marker, title: marker.title ?? "", time: markerTime(marker.time) })));
  const [saved, setSaved] = useState(initialMarkers);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const markers = rows.map(row => ({ ...row, title: row.title.trim() || undefined, time: parseVideoTime(row.time) ?? NaN }));
  const signature = (items: TrackMarker[]) => JSON.stringify(items.map(marker => [
    marker.id, marker.title?.trim() || "", Math.round(marker.time * 1000) / 1000,
  ]));
  const dirty = signature(markers) !== signature(saved);
  function clearFeedback() { setError(""); setMessage(""); }
  function add(time?: number) {
    clearFeedback();
    if (rows.length >= MAX_MARKERS) return;
    setRows(previous => [...previous, { id: crypto.randomUUID(), title: "", time: time === undefined ? "" : markerTime(time) }]);
  }
  function fillFromSegments() {
    clearFeedback();
    try {
      const combined = addSegmentStartMarkers(track, markers);
      const added = combined.length - rows.length;
      if (!added) {
        setMessage("모든 구간 시작점에 이미 마커가 있어요.");
        return;
      }
      const existingRows = new Map(rows.map(row => [row.id, row]));
      setRows(combined.map(marker => existingRows.get(marker.id) ?? {
        id: marker.id, title: marker.title ?? "", time: String(marker.time),
      }));
      setMessage(`구간 시작점 ${added}개를 마커 목록에 추가했어요.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "구간 시작점을 가져오지 못했어요.");
    }
  }
  async function save() {
    if (pending.current) return;
    clearFeedback();
    let validated: TrackMarker[];
    try { validated = validateMarkers(track, markers); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "마커를 확인해 주세요."); return; }
    pending.current = true; setBusy(true);
    try {
      if (await onSave(track.id, validated)) {
        setSaved(validated);
        setRows(validated.map(marker => ({ ...marker, title: marker.title ?? "", time: markerTime(marker.time) })));
        setMessage("마커를 저장했어요.");
      } else setError("마커를 저장하지 못했어요. 입력한 내용을 유지합니다.");
    } catch { setError("마커를 저장하지 못했어요. 다시 시도해 주세요."); }
    finally { pending.current = false; setBusy(false); }
  }
  return <details className="track-markers" open>
    <summary><Flag size={14} />마커 관리{saved.length > 0 ? ` (${saved.length}개 저장됨)` : ""}</summary>
    <p>시간만 저장하거나, 원하는 시점에 이름을 붙이세요. 시간은 초, 분:초, 시:분:초로 입력하며, 마커는 아래 버튼으로 별도 저장해요.{track.youtubeStart !== undefined && " 이 구간 곡의 시작이 0초입니다."}</p>
    <fieldset disabled={busy} onKeyDown={event => {
      if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); event.stopPropagation(); }
    }}>
      {!rows.length && <p className="marker-empty">아직 마커가 없어요.</p>}
      {rows.map((row, index) => <div className="marker-edit-row" key={row.id}>
        <label>이름(선택)<input aria-label={`${index + 1}번 마커 이름`} maxLength={MAX_MARKER_TITLE_LENGTH} placeholder="이름 없이 저장 가능" value={row.title} onChange={event => {
          setRows(previous => previous.map(item => item.id === row.id ? { ...item, title: event.target.value } : item)); clearFeedback();
        }} /></label>
        <label>시간<input aria-label={`${index + 1}번 마커 시간`} value={row.time} placeholder="1:23.5" onChange={event => {
          setRows(previous => previous.map(item => item.id === row.id ? { ...item, time: event.target.value } : item)); clearFeedback();
        }} /></label>
        <button type="button" className="icon-button" aria-label={`${index + 1}번 마커로 이동`} disabled={!onSeek || !Number.isFinite(markers[index].time) || markers[index].time < 0 || (track.duration > 0 && markers[index].time > track.duration)} onClick={() => onSeek?.(markers[index].time)}><Flag size={14} /></button>
        <button type="button" className="icon-button" aria-label={`${index + 1}번 마커 삭제`} onClick={() => {
          setRows(previous => previous.filter(item => item.id !== row.id)); clearFeedback();
        }}><Trash2 size={14} /></button>
      </div>)}
      <div className="marker-editor-actions">
        <button type="button" className="secondary" disabled={rows.length >= MAX_MARKERS} onClick={() => add()}><Plus size={14} />마커 추가</button>
        {getPosition && <button type="button" className="secondary" disabled={rows.length >= MAX_MARKERS} onClick={() => {
          const time = getPosition();
          if (time !== null) add(time);
        }}><MapPinPlus size={14} />현재 위치 추가</button>}
        {track.source === "youtube" && track.youtubeStart === undefined && !!track.youtubeSegments?.length && (
          <button type="button" className="secondary" onClick={fillFromSegments}>저장된 구간 시작점 가져오기</button>
        )}
        <button type="button" className="secondary" disabled={!dirty} onClick={() => void save()}>{busy ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />}마커 저장</button>
      </div>
      {dirty && <p className="edit-hint">수정한 마커는 ‘마커 저장’을 눌러 적용하세요.</p>}
    </fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </details>;
}
