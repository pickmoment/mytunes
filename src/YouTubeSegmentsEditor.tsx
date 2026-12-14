import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { LoaderCircle, Plus, Scissors, Trash2 } from "lucide-react";
import type { Track, TrackMarker, YouTubeSegment } from "./types";
import { MAX_YOUTUBE_SEGMENTS, parseVideoTime, validateYouTubeSegments } from "./youtube-segments";
import { formatTime } from "./library";
import "./youtube-segments.css";
import MarkerSelect from "./MarkerSelect";
import { trackMarkers, validateMarkers } from "./markers";

export type SegmentRow = { id: string; title: string; start: string; end: string };
const timeText = (seconds: number) => String(seconds);
export function segmentRowsFor(track: Track): SegmentRow[] {
  return track.youtubeSegments?.length
    ? track.youtubeSegments.map((part, index) => ({ id: `${index}`, title: part.title, start: timeText(part.start), end: timeText(part.end) }))
    : [{ id: "0", title: "", start: "0:00", end: "" }];
}
export function segmentsFromRows(rows: SegmentRow[]): YouTubeSegment[] {
  return rows.map(row => ({ title: row.title.trim(), start: parseVideoTime(row.start) ?? NaN, end: parseVideoTime(row.end) ?? NaN }));
}

export default function YouTubeSegmentsEditor({ track, rows, setRows, markerDraft, dirty, disabled, onCreate }: {
  track: Track;
  rows: SegmentRow[];
  setRows: Dispatch<SetStateAction<SegmentRow[]>>;
  markerDraft?: TrackMarker[];
  dirty: boolean;
  disabled?: boolean;
  onCreate: (track: Track) => Promise<boolean>;
}) {
  const savedPlan = track.youtubeSegments ?? [];
  const markers = trackMarkers({ duration: track.duration, markers: markerDraft ?? track.markers });
  const [creating, setCreating] = useState(false);
  const pending = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [importResult, setImportResult] = useState<{ message: string; error?: boolean }>();
  function clearFeedback() { setMessage(""); setError(""); setImportResult(undefined); }
  function update(id: string, field: "title" | "start" | "end", value: string) {
    setRows(previous => previous.map(row => row.id === id ? { ...row, [field]: value } : row));
    clearFeedback();
  }
  function fillFromMarkers() {
    try {
      const videoEnd = track.duration > 0 ? track.duration : undefined;
      const parts = (markerDraft ? validateMarkers(track, markerDraft) : markers)
        .filter(marker => videoEnd === undefined || marker.time < videoEnd)
        .map((marker, index) => ({ start: marker.time, title: marker.title?.trim() || `구간 ${index + 1}` }));
      if (!parts.length) throw new Error("영상 끝보다 앞에 마커를 추가해 주세요.");
      if (parts.length > MAX_YOUTUBE_SEGMENTS) throw new Error(`구간은 영상마다 최대 ${MAX_YOUTUBE_SEGMENTS}개까지 등록할 수 있어요.`);
      const draft = parts.map((part, index) => ({ ...part, end: parts[index + 1]?.start ?? videoEnd }));
      validateYouTubeSegments(track, draft.flatMap(part => part.end === undefined ? [] : [{ ...part, end: part.end }]), true);
      setRows(draft.map(part => ({ id: crypto.randomUUID(), title: part.title, start: timeText(part.start), end: part.end === undefined ? "" : timeText(part.end) })));
      clearFeedback();
      setImportResult({ message: `${draft.length}개 구간을 채웠어요.${videoEnd === undefined ? " 마지막 구간의 끝 시간을 입력해 주세요." : ""}` });
    } catch (failure) {
      setImportResult({ message: failure instanceof Error ? failure.message : "구간을 가져오지 못했어요.", error: true });
    }
  }
  async function create() {
    if (pending.current || disabled || dirty || !savedPlan.length) return;
    pending.current = true; setCreating(true); clearFeedback();
    try {
      if (await onCreate(track)) setMessage("저장된 구간으로 곡을 생성했어요. 이미 생성된 구간은 건너뛰었습니다.");
      else setError("곡을 생성하지 못했어요. 다시 시도해 주세요.");
    } catch { setError("곡을 생성하지 못했어요. 다시 시도해 주세요."); }
    finally { pending.current = false; setCreating(false); }
  }
  return (
    <details className="youtube-segments">
      <summary><Scissors size={14} />구간 정보 · 곡 생성{savedPlan.length ? ` (${savedPlan.length}개 저장됨)` : ""}</summary>
      <p>시작·끝 시간과 제목을 원본 영상에 저장한 뒤, ‘저장된 구간으로 곡 생성’을 눌러 별도 곡을 만드세요. 시간은 초, 분:초, 시:분:초로 입력할 수 있어요.{track.duration > 0 && ` 영상 길이 ${formatTime(track.duration)}.`}</p>
      <fieldset disabled={disabled || creating} onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); event.stopPropagation(); } }}>
        {rows.map((row, index) => (
          <div className="youtube-segment-row" key={row.id}>
            <label>곡 제목<input aria-label={`${index + 1}번 구간 제목`} maxLength={300} value={row.title} placeholder={`구간 ${index + 1} 제목`} onChange={event => update(row.id, "title", event.target.value)} /></label>
            <label>시작<input aria-label={`${index + 1}번 구간 시작`} value={row.start} placeholder="0:00" onChange={event => update(row.id, "start", event.target.value)} /><MarkerSelect label={`${index + 1}번 구간 시작 마커`} markers={markers} onSelect={time => update(row.id, "start", String(time))} deferOptions /></label>
            <label>끝<input aria-label={`${index + 1}번 구간 끝`} value={row.end} placeholder="3:30" onChange={event => update(row.id, "end", event.target.value)} /><MarkerSelect label={`${index + 1}번 구간 끝 마커`} markers={markers} onSelect={time => update(row.id, "end", String(time))} deferOptions /></label>
            <button type="button" className="icon-button" aria-label={`${index + 1}번 구간 삭제`} onClick={() => { setRows(previous => previous.filter(item => item.id !== row.id)); clearFeedback(); }}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="youtube-segment-actions">
          <button type="button" className="secondary" disabled={rows.length >= MAX_YOUTUBE_SEGMENTS} onClick={() => { setRows(previous => [...previous, { id: crypto.randomUUID(), title: "", start: previous.at(-1)?.end || "0:00", end: "" }]); clearFeedback(); }}><Plus size={14} />구간 추가</button>
          <div className="editor-import-actions">
            <button type="button" className="secondary" disabled={!(markerDraft?.length ?? markers.length)} onClick={fillFromMarkers}
              title="마커부터 다음 마커까지 구간을 만들어 편집 목록을 바꿔요.">마커에서 구간 가져오기</button>
            <button type="button" className="secondary" disabled={!rows.length} onClick={() => { setRows([]); clearFeedback(); }}>구간 정보 초기화</button>
          </div>
        </div>
        {importResult && <p className={importResult.error ? "form-error" : "edit-hint"} role={importResult.error ? "alert" : "status"}>{importResult.message}</p>}
        <button type="button" className="primary full-width link-import-button" disabled={dirty || !savedPlan.length} onClick={() => void create()}>{creating ? <LoaderCircle size={14} className="spin" /> : <Scissors size={14} />}저장된 {savedPlan.length}개 구간으로 곡 생성</button>
        {dirty && <p className="edit-hint">곡을 만들려면 아래 ‘저장하기’를 누른 뒤 음악 디테일을 다시 열어 주세요.</p>}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
