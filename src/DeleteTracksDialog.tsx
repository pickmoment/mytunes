import { LoaderCircle, Trash2 } from "lucide-react";
import { Dialog } from "./ui";
import type { Track } from "./types";

export default function DeleteTracksDialog({ tracks, deleting, error, onConfirm, close }: {
  tracks: Track[]; deleting: boolean; error: string; onConfirm: () => void; close: () => void;
}) {
  return (
    <Dialog title="선택한 곡 삭제" eyebrow="DELETE MUSIC" close={() => { if (!deleting) close(); }}>
      <p className="dialog-description"><strong>{tracks.length}곡</strong>을 라이브러리에서 삭제할까요?</p>
      <ul className="delete-track-list" aria-label="삭제할 음악 목록">{tracks.map(track => <li key={track.id}><strong>{track.title}</strong><span>{track.artist}</span></li>)}</ul>
      <p className="edit-hint">플레이리스트·재생 대기열·재생 기록에서도 제거됩니다. 원본 파일과 영상은 그대로 유지됩니다.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={deleting} onClick={close}>취소</button>
        <button type="button" className="primary delete-confirm" disabled={deleting} onClick={onConfirm}>{deleting ? <LoaderCircle size={16} className="spin" /> : <Trash2 size={16} />}{deleting ? "삭제 중…" : `${tracks.length}곡 삭제`}</button>
      </div>
    </Dialog>
  );
}
