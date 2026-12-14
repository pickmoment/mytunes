import { useRef, useState } from "react";
import { Check, LoaderCircle, Plus, Scissors, Trash2 } from "lucide-react";
import type { Track, YouTubeSegment } from "./types";
import { MAX_YOUTUBE_SEGMENTS, parseVideoTime, parseYouTubeSegmentText, validateYouTubeSegments } from "./youtube-segments";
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
  const [importText, setImportText] = useState("");
  const [importResult, setImportResult] = useState<{ message: string; error?: boolean }>();
  const segments = rows.map(row => ({ title: row.title.trim(), start: parseVideoTime(row.start) ?? NaN, end: parseVideoTime(row.end) ?? NaN }));
  const dirty = JSON.stringify(segments) !== JSON.stringify(savedPlan);
  function clearFeedback() { setMessage(""); setError(""); setImportResult(undefined); }
  function update(id: number, field: "title" | "start" | "end", value: string) {
    setRows(previous => previous.map(row => row.id === id ? { ...row, [field]: value } : row));
    clearFeedback();
  }
  function fillFrom(source: "text" | "markers") {
    try {
      const videoEnd = track.duration > 0 ? track.duration : undefined;
      const parts = source === "text" ? parseYouTubeSegmentText(importText) : markers
        .filter(marker => videoEnd === undefined || marker.time < videoEnd)
        .map((marker, index) => ({ start: marker.time, title: marker.title?.trim() || `구간 ${index + 1}` }));
      if (!parts.length) throw new Error("영상 끝보다 앞에 마커를 추가해 주세요.");
      const draft = parts.map((part, index) => ({ ...part, end: parts[index + 1]?.start ?? videoEnd }));
      validateYouTubeSegments(track, draft.flatMap(part => part.end === undefined ? [] : [{ ...part, end: part.end }]), true);
      setRows(draft.map(part => ({ id: sequence.current++, title: part.title, start: timeText(part.start), end: part.end === undefined ? "" : timeText(part.end) })));
      clearFeedback();
      setImportResult({ message: `${draft.length}개 구간을 채웠어요.${videoEnd === undefined ? " 마지막 구간의 끝 시간을 입력해 주세요." : ""}` });
    } catch (failure) {
      setImportResult({ message: failure instanceof Error ? failure.message : "구간을 가져오지 못했어요.", error: true });
    }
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
        {!!markers.length && <details className="youtube-segment-import">
          <summary>마커에서 구간 가져오기</summary>
          <p className="edit-hint">저장한 마커부터 다음 마커까지 구간을 만들고, 마커 이름을 제목으로 사용해 아래 편집 목록을 바꿉니다.</p>
          <button type="button" className="secondary" onClick={() => fillFrom("markers")}>저장된 마커로 구간 채우기</button>
        </details>}
        <details className="youtube-segment-import">
          <summary>텍스트에서 구간 가져오기</summary>
          <label>
            타임스탬프와 곡 제목
            <textarea rows={4} value={importText} placeholder={"0:01 첫 번째 곡\n4:03 두 번째 곡"} onChange={event => { setImportText(event.target.value); setImportResult(undefined); }} />
          </label>
          <p className="edit-hint">YouTube 댓글이나 설명의 타임스탬프를 붙여넣으세요. 추출한 구간으로 아래 편집 목록을 바꿉니다.</p>
          <button type="button" className="secondary" disabled={!importText.trim()} onClick={() => fillFrom("text")}>구간 추출</button>
        </details>
        {importResult && <p className={importResult.error ? "form-error" : "edit-hint"} role={importResult.error ? "alert" : "status"}>{importResult.message}</p>}
        {rows.map((row, index) => (
          <div className="youtube-segment-row" key={row.id}>
            <label>곡 제목<input aria-label={`${index + 1}번 구간 제목`} maxLength={300} value={row.title} placeholder={`구간 ${index + 1} 제목`} onChange={event => update(row.id, "title", event.target.value)} /></label>
            <label>시작<input aria-label={`${index + 1}번 구간 시작`} value={row.start} placeholder="0:00" onChange={event => update(row.id, "start", event.target.value)} /><MarkerSelect label={`${index + 1}번 구간 시작 마커`} markers={markers} onSelect={time => update(row.id, "start", String(time))} /></label>
            <label>끝<input aria-label={`${index + 1}번 구간 끝`} value={row.end} placeholder="3:30" onChange={event => update(row.id, "end", event.target.value)} /><MarkerSelect label={`${index + 1}번 구간 끝 마커`} markers={markers} onSelect={time => update(row.id, "end", String(time))} /></label>
            <button type="button" className="icon-button" aria-label={`${index + 1}번 구간 삭제`} onClick={() => { setRows(previous => previous.filter(item => item.id !== row.id)); clearFeedback(); }}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="youtube-segment-actions">
          <button type="button" className="secondary" disabled={rows.length >= MAX_YOUTUBE_SEGMENTS} onClick={() => { setRows(previous => [...previous, { id: sequence.current++, title: "", start: previous.at(-1)?.end || "0:00", end: "" }]); clearFeedback(); }}><Plus size={14} />구간 추가</button>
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
