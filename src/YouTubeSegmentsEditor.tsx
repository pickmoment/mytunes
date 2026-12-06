import { useRef, useState } from "react";
import { Check, LoaderCircle, Plus, Scissors, Trash2 } from "lucide-react";
import type { Track, YouTubeSegment } from "./types";
import { parseVideoTime, validateYouTubeSegments } from "./youtube-segments";
import { formatTime } from "./library";
import "./youtube-segments.css";
import MarkerSelect from "./MarkerSelect";
import { trackMarkers } from "./markers";

type Row = { id: number; title: string; start: string; end: string };
const timeText = (seconds: number) => String(seconds);
export default function YouTubeSegmentsEditor({ track, onSavePlan, onCreate }: {
  track: Track;
  onSavePlan: (track: Track, segments: YouTubeSegment[]) => Promise<boolean>;
  onCreate: (track: Track) => Promise<boolean>;
}) {
  const initial = track.youtubeSegments ?? [];
  const markers = trackMarkers(track);
  const sequence = useRef(Math.max(1, initial.length));
  const [rows, setRows] = useState<Row[]>(() => initial.length ? initial.map((part, id) => ({ id, title: part.title, start: timeText(part.start), end: timeText(part.end) })) : [{ id: 0, title: "", start: "0:00", end: "" }]);
  const [savedPlan, setSavedPlan] = useState<YouTubeSegment[]>(initial);
  const [busy, setBusy] = useState<"save" | "create" | null>(null);
  const pending = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const segments = rows.map(row => ({ title: row.title.trim(), start: parseVideoTime(row.start) ?? NaN, end: parseVideoTime(row.end) ?? NaN }));
  const dirty = JSON.stringify(segments) !== JSON.stringify(savedPlan);
  function clearFeedback() { setMessage(""); setError(""); }
  function update(id: number, field: "title" | "start" | "end", value: string) {
    setRows(previous => previous.map(row => row.id === id ? { ...row, [field]: value } : row));
    clearFeedback();
  }
  async function save() {
    if (pending.current) return;
    clearFeedback();
    let plan: YouTubeSegment[];
    try { plan = validateYouTubeSegments(track, segments, true); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "구간 정보를 확인해 주세요."); return; }
    pending.current = true; setBusy("save");
    try {
      if (await onSavePlan(track, plan)) { setSavedPlan(plan); setMessage("원본 영상에 구간 정보를 저장했어요. 곡 생성은 별도로 진행하세요."); }
      else setError("구간 정보를 저장하지 못했어요. 다시 시도해 주세요.");
    } catch { setError("구간 정보를 저장하지 못했어요. 다시 시도해 주세요."); }
    finally { pending.current = false; setBusy(null); }
  }
  async function create() {
    if (pending.current || dirty || !savedPlan.length) return;
    pending.current = true; setBusy("create"); clearFeedback();
    try {
      if (await onCreate(track)) setMessage("저장된 구간으로 곡을 생성했어요. 이미 생성된 구간은 건너뛰었습니다.");
      else setError("곡을 생성하지 못했어요. 다시 시도해 주세요.");
    } catch { setError("곡을 생성하지 못했어요. 다시 시도해 주세요."); }
    finally { pending.current = false; setBusy(null); }
  }
  return (
    <details className="youtube-segments">
      <summary><Scissors size={14} />구간 정보 · 곡 생성{savedPlan.length ? ` (${savedPlan.length}개 저장됨)` : ""}</summary>
      <p>시작·끝 시간과 제목을 원본 영상에 저장한 뒤, ‘저장된 구간으로 곡 생성’을 눌러 별도 곡을 만드세요. 시간은 초, 분:초, 시:분:초로 입력할 수 있어요.{track.duration > 0 && ` 영상 길이 ${formatTime(track.duration)}.`}</p>
      <fieldset disabled={!!busy} onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); event.stopPropagation(); } }}>
        {rows.map((row, index) => (
          <div className="youtube-segment-row" key={row.id}>
            <label>곡 제목<input aria-label={`${index + 1}번 구간 제목`} maxLength={300} value={row.title} placeholder={`구간 ${index + 1} 제목`} onChange={event => update(row.id, "title", event.target.value)} /></label>
            <label>시작<input aria-label={`${index + 1}번 구간 시작`} value={row.start} placeholder="0:00" onChange={event => update(row.id, "start", event.target.value)} /><MarkerSelect label={`${index + 1}번 구간 시작 마커`} markers={markers} onSelect={time => update(row.id, "start", String(time))} /></label>
            <label>끝<input aria-label={`${index + 1}번 구간 끝`} value={row.end} placeholder="3:30" onChange={event => update(row.id, "end", event.target.value)} /><MarkerSelect label={`${index + 1}번 구간 끝 마커`} markers={markers} onSelect={time => update(row.id, "end", String(time))} /></label>
            <button type="button" className="icon-button" aria-label={`${index + 1}번 구간 삭제`} onClick={() => { setRows(previous => previous.filter(item => item.id !== row.id)); clearFeedback(); }}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="youtube-segment-actions">
          <button type="button" className="secondary" disabled={rows.length >= 100} onClick={() => { setRows(previous => [...previous, { id: sequence.current++, title: "", start: previous.at(-1)?.end || "0:00", end: "" }]); clearFeedback(); }}><Plus size={14} />구간 추가</button>
          <button type="button" className="secondary" disabled={!dirty} onClick={() => void save()}>{busy === "save" ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />}구간 정보 저장</button>
        </div>
        <button type="button" className="primary full-width link-import-button" disabled={dirty || !savedPlan.length} onClick={() => void create()}>{busy === "create" ? <LoaderCircle size={14} className="spin" /> : <Scissors size={14} />}저장된 {savedPlan.length}개 구간으로 곡 생성</button>
        {dirty && <p className="edit-hint">수정한 구간 정보를 먼저 저장해 주세요.</p>}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
