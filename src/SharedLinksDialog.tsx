import { useEffect, useRef, useState } from "react";
import { Check, Link2, LoaderCircle, Music2, Play, Plus, ShieldCheck } from "lucide-react";
import type { Track } from "./types";
import { Dialog } from "./ui";
import { linkIdentity } from "./link-tracks";
import { readShareHash } from "./share-links";
import { formatTime } from "./library";
import { isDropboxHost } from "./dropbox";
import "./shared-links.css";

export default function SharedLinksDialog({ hash, existing, ready, importing, progress, onImport, close }: {
  hash: string; existing: Track[]; ready: boolean; importing: boolean;
  progress?: string;
  onImport: (tracks: Track[]) => Promise<boolean>; close: () => void;
}) {
  const [tracks, setTracks] = useState<Track[]>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const active = useRef(true);
  const selectAll = useRef<HTMLInputElement>(null);
  useEffect(() => {
    active.current = true;
    let current = true;
    setTracks(undefined); setChosen([]); setError("");
    void readShareHash(hash).then(result => {
      if (!current) return;
      setTracks(result); setChosen(result.map(track => track.id));
    }).catch(failure => { if (current) setError(failure instanceof Error ? failure.message : "공유 링크를 읽지 못했어요."); });
    return () => { current = false; active.current = false; };
  }, [hash]);
  const keys = new Set(existing.map(linkIdentity));
  const available = (tracks ?? []).filter(track => !keys.has(linkIdentity(track)));
  const selected = available.filter(track => chosen.includes(track.id));
  const blocked = !ready || importing || saving;
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = selected.length > 0 && selected.length < available.length;
  }, [selected.length, available.length, ready]);
  async function add() {
    if (pending.current || blocked || !selected.length) return;
    pending.current = true; setSaving(true); setError("");
    try {
      if (await onImport(selected)) { if (active.current) close(); }
      else if (active.current) setError("음악을 추가하지 못했어요. 잠시 후 다시 시도해 주세요.");
    } catch { if (active.current) setError("음악을 추가하지 못했어요. 잠시 후 다시 시도해 주세요."); }
    finally { pending.current = false; if (active.current) setSaving(false); }
  }
  return (
    <Dialog title="공유받은 음악 추가" eyebrow="A LITTLE MUSIC FOR YOU" close={close} closeDisabled={saving} className="shared-music-dialog">
      <p className="shared-intro">마음에 드는 곡을 내 라이브러리에 담아 보세요.</p>
      {(!tracks && !error || !ready) && <div className="shared-loading" role="status"><LoaderCircle size={20} className="spin" /><span>{!ready ? "내 라이브러리를 불러오고 있어요" : "공유 목록을 읽고 있어요"}</span></div>}
      {tracks && ready && <>
        <div className="shared-selection-bar">
          <label><input ref={selectAll} type="checkbox" aria-label="공유 음악 전체 선택" disabled={blocked || !available.length} checked={!!available.length && selected.length === available.length} onChange={event => setChosen(event.target.checked ? available.map(track => track.id) : [])} /><span>전체 선택 <b>{selected.length}<span> / {tracks.length}곡</span></b></span></label>
          {tracks.length > available.length && <small>이미 추가됨 {tracks.length - available.length}곡</small>}
        </div>
        <div className="shared-track-list" role="group" aria-label="공유받은 음악 목록" aria-busy={saving}>{tracks.map(track => {
          const duplicate = keys.has(linkIdentity(track));
          let source = "음악 링크";
          try { source = track.source === "youtube" ? "YouTube" : isDropboxHost(new URL(track.url!).hostname) ? "Dropbox" : new URL(track.url!).hostname; } catch { /* Keep the source label. */ }
          return <label className={`shared-track${duplicate ? " is-added" : ""}`} key={track.id}>
            <input type="checkbox" aria-label={`${track.title} 선택`} checked={!duplicate && chosen.includes(track.id)} disabled={blocked || duplicate} onChange={event => setChosen(previous => event.target.checked ? [...previous, track.id] : previous.filter(id => id !== track.id))} />
            <span className="shared-track-icon" aria-hidden="true">{track.source === "youtube" ? <Play size={17} /> : <Music2 size={19} />}</span>
            <span className="shared-track-copy"><strong title={track.title}>{track.title}</strong><small>{track.artist && track.artist !== source && track.artist !== "알 수 없는 아티스트" ? `${track.artist} · ` : ""}{source}{track.youtubeStart !== undefined ? ` · ${formatTime(track.youtubeStart)}–${formatTime(track.youtubeEnd ?? 0)}` : ""}</small></span>
            {duplicate && <span className="shared-added"><Check size={13} />추가됨</span>}
          </label>;
        })}</div>
        {!available.length && <p className="shared-complete"><Check size={15} />모든 곡이 이미 내 라이브러리에 있어요.</p>}
      </>}
      {saving ? <div className="shared-import-progress" role="status"><LoaderCircle size={17} className="spin" /><span>{progress || "곡 정보를 가져오고 있어요"}</span></div> : <details className="shared-import-details"><summary><Link2 size={14} />곡 정보는 어떻게 가져오나요?</summary><p>추가할 때 원본의 커버·가사 등을 읽고, 공유받은 제목·가수와 직접 수정한 정보를 적용해요. 태그와 좋아요는 가져오지 않아요.</p></details>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="shared-safety"><ShieldCheck size={14} /><span>내 음악·플레이리스트·디자인 설정은 그대로 유지돼요.</span></div>
      <div className="dialog-actions shared-actions"><button type="button" className="secondary" disabled={saving} onClick={close}>{available.length ? "취소" : "닫기"}</button><button type="button" className="primary" disabled={blocked || !selected.length} onClick={() => void add()}>{saving ? <LoaderCircle size={16} className="spin" /> : <Plus size={16} />}{saving ? "정보 가져오는 중" : `${selected.length}곡 추가`}</button></div>
    </Dialog>
  );
}
