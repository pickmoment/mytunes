import { useRef, useState } from "react";
import { LoaderCircle, Plus, Scissors, Trash2 } from "lucide-react";
import type { Track } from "./types";
import { createYouTubeSegments, parseVideoTime } from "./youtube-segments";
import type { YouTubeSegment } from "./youtube-segments";
import { formatTime } from "./library";
import "./youtube-segments.css";

type Row = { id: number; title: string; start: string; end: string };
export default function YouTubeSegmentsEditor({ track, onCreate }: {
  track: Track;
  onCreate: (track: Track, segments: YouTubeSegment[]) => Promise<boolean>;
}) {
  const sequence = useRef(1);
  const [rows, setRows] = useState<Row[]>([{ id: 0, title: "", start: "0:00", end: "" }]);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  function update(id: number, field: "title" | "start" | "end", value: string) {
    setRows((previous) => previous.map((row) => row.id === id ? { ...row, [field]: value } : row));
    setMessage("");
    setError("");
  }
  async function save() {
    if (pending.current) return;
    setError("");
    const segments = rows.map((row) => ({ title: row.title, start: parseVideoTime(row.start) ?? NaN, end: parseVideoTime(row.end) ?? NaN }));
    try { createYouTubeSegments(track, segments); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "구간 정보를 확인해 주세요."); return; }
    pending.current = true;
    setBusy(true);
    try {
      if (await onCreate(track, segments)) setMessage(`${segments.length}개 구간을 별도 곡으로 저장했어요.`);
      else setError("구간을 저장하지 못했어요. 중복 구간이나 저장 공간을 확인한 뒤 다시 시도해 주세요.");
    } finally { pending.current = false; setBusy(false); }
  }
  return (
    <details className="youtube-segments">
      <summary><Scissors size={14} />구간별로 곡 나누기</summary>
      <p>원본 영상의 시작·끝 시간과 곡 제목을 입력하세요. 원본은 유지하고 각 구간을 별도 곡으로 저장합니다. 시간은 초, 분:초, 시:분:초로 입력할 수 있어요.{track.duration > 0 && ` 영상 길이 ${formatTime(track.duration)}.`}</p>
      <fieldset disabled={busy} onKeyDown={(event) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); event.stopPropagation(); } }}>
        {rows.map((row, index) => (
          <div className="youtube-segment-row" key={row.id}>
            <label>곡 제목<input aria-label={`${index + 1}번 구간 제목`} maxLength={300} value={row.title} placeholder={`구간 ${index + 1} 제목`} onChange={(event) => update(row.id, "title", event.target.value)} /></label>
            <label>시작<input aria-label={`${index + 1}번 구간 시작`} value={row.start} placeholder="0:00" onChange={(event) => update(row.id, "start", event.target.value)} /></label>
            <label>끝<input aria-label={`${index + 1}번 구간 끝`} value={row.end} placeholder="3:30" onChange={(event) => update(row.id, "end", event.target.value)} /></label>
            <button type="button" className="icon-button" aria-label={`${index + 1}번 구간 삭제`} disabled={rows.length === 1} onClick={() => { setRows((previous) => previous.filter((item) => item.id !== row.id)); setMessage(""); setError(""); }}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="youtube-segment-actions">
          <button type="button" className="secondary" disabled={rows.length >= 100} onClick={() => { setRows((previous) => [...previous, { id: sequence.current++, title: "", start: previous.at(-1)!.end, end: "" }]); setMessage(""); setError(""); }}><Plus size={14} />구간 추가</button>
          <button type="button" className="primary" disabled={!!message} onClick={() => void save()}>{busy ? <LoaderCircle size={14} className="spin" /> : <Scissors size={14} />}{rows.length}개 구간 저장</button>
        </div>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
