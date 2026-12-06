import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import type { Track } from "./types";
import { Dialog } from "./ui";
import { linkIdentity } from "./link-tracks";
import { readShareHash } from "./share-links";
import { formatTime } from "./library";

export default function SharedLinksDialog({ hash, existing, ready, importing, onImport, close }: {
  hash: string; existing: Track[]; ready: boolean; importing: boolean;
  onImport: (tracks: Track[]) => Promise<boolean>; close: () => void;
}) {
  const [tracks, setTracks] = useState<Track[]>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const active = useRef(true);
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
    <Dialog title="공유받은 음악 추가" eyebrow="MUSIC SHARED WITH YOU" close={close}>
      <p className="dialog-description">라이브러리에 추가할 곡을 선택하세요. 추가 버튼을 누르면 선택한 음악만 저장합니다.</p>
      {(!tracks && !error || !ready) && <p role="status"><LoaderCircle size={16} className="spin" />{!ready ? "내 라이브러리를 불러오고 있어요." : "공유 목록을 읽고 있어요."}</p>}
      {tracks && ready && <>
        <label className="destination-option"><input type="checkbox" aria-label="공유 음악 전체 선택" disabled={blocked || !available.length} checked={!!available.length && selected.length === available.length} onChange={event => setChosen(event.target.checked ? available.map(track => track.id) : [])} />{selected.length}곡 선택 · 전체 {tracks.length}곡{tracks.length > available.length ? ` · 이미 추가됨 ${tracks.length - available.length}곡` : ""}</label>
        <div className="destination-list" role="group" aria-label="공유받은 음악 목록">{tracks.map(track => {
          const duplicate = keys.has(linkIdentity(track));
          return <label className={`destination-option${duplicate ? " already-added" : ""}`} key={track.id}><input type="checkbox" checked={!duplicate && chosen.includes(track.id)} disabled={blocked || duplicate} onChange={event => setChosen(previous => event.target.checked ? [...previous, track.id] : previous.filter(id => id !== track.id))} /><span><strong>{track.title}</strong><small>{track.artist}{track.youtubeStart !== undefined ? ` · ${formatTime(track.youtubeStart)}–${formatTime(track.youtubeEnd ?? 0)}` : ""}{duplicate ? " · 이미 추가됨" : ""}</small></span></label>;
        })}</div>
        {!available.length && <p className="edit-hint">공유된 음악이 모두 라이브러리에 있어요.</p>}
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>{available.length ? "취소" : "닫기"}</button><button type="button" className="primary" disabled={blocked || !selected.length} onClick={() => void add()}>{saving ? <LoaderCircle size={16} className="spin" /> : <Plus size={16} />}{selected.length}곡 추가</button></div>
    </Dialog>
  );
}
