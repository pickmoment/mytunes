import { useState } from "react";
import { Download, Link2, LoaderCircle } from "lucide-react";
import type { Playlist, Track } from "./types";
import { exportLinkTracks, isLinkTrack } from "./link-transfer";
import { Dialog } from "./ui";
import { formatTime } from "./library";

export default function ExportLinksDialog({ tracks, playlists, results, selectedIds, close }: {
  tracks: Track[]; playlists: Playlist[]; results: Track[]; selectedIds: string[]; close: () => void;
}) {
  const initialScope = selectedIds.length ? "selected" : "current";
  const [scope, setScope] = useState(initialScope);
  const [chosen, setChosen] = useState<string[]>(() => (selectedIds.length ? tracks.filter(track => selectedIds.includes(track.id)) : results).filter(isLinkTrack).map(track => track.id));
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  function choose(ids: string[]) { setChosen(ids); setShareUrl(""); setShareStatus(""); setError(""); }
  async function share() {
    if (sharing) return;
    setSharing(true); setError(""); setShareStatus("");
    try {
      const { createShareUrl } = await import("./share-links");
      const url = await createShareUrl(selected, window.location.href);
      setShareUrl(url);
      try { await navigator.clipboard.writeText(url); setShareStatus("공유 링크를 복사했어요. 받은 사람이 추가할 곡을 선택할 수 있어요."); }
      catch { setShareStatus("아래 주소를 복사해서 공유해 주세요. 받은 사람이 추가할 곡을 선택할 수 있어요."); }
    } catch (failure) { setShareUrl(""); setError(failure instanceof Error ? failure.message : "공유 링크를 만들지 못했어요."); }
    finally { setSharing(false); }
  }
  function candidates(value: string): Track[] {
    const list = playlists.find(list => `playlist:${list.id}` === value);
    const ids = value === "selected" ? selectedIds : list?.trackIds;
    return (value === "current" ? results : ids ? ids.map(id => tracks.find(track => track.id === id)).filter((track): track is Track => !!track) : tracks).filter(track => isLinkTrack(track) && (value === "current" || value === "selected" || !track.hidden));
  }
  const options = candidates(scope);
  const selected = options.filter(track => chosen.includes(track.id));
  function download() {
    let url: string | undefined;
    try {
      url = URL.createObjectURL(new Blob([exportLinkTracks(selected)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `mytunes-links-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link); link.click(); link.remove();
      const downloadUrl = url;
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      setError("");
    } catch {
      if (url) URL.revokeObjectURL(url);
      setError("파일을 내보내지 못했어요. 다시 시도해 주세요.");
    }
  }
  return (
    <Dialog title="링크 음악 내보내기" eyebrow="TAKE YOUR LINKS" close={close}>
      <p className="dialog-description">가져갈 목록과 곡을 고르세요. 제목·채널·태그·좋아요·구간 정보를 JSON 파일로 저장하거나 링크로 공유합니다.</p>
      <label className="form-label">대상 목록<select disabled={sharing} value={scope} onChange={(event) => { const next = event.target.value; setScope(next); choose(candidates(next).map(track => track.id)); }}>
        <option value="current">현재 보고 있는 목록</option>
        <option value="all">모든 링크 음악</option>
        {!!selectedIds.length && <option value="selected">선택한 음악</option>}
        {playlists.map(list => <option key={list.id} value={`playlist:${list.id}`}>{list.name}</option>)}
      </select></label>
      <label className="destination-option"><input type="checkbox" checked={!!options.length && selected.length === options.length} disabled={sharing || !options.length} onChange={(event) => choose(event.target.checked ? options.map(track => track.id) : [])} />대상 전체 선택 · {selected.length}/{options.length}곡</label>
      <div className="destination-list" role="group" aria-label="내보낼 링크 음악">
        {options.map(track => <label className="destination-option" key={track.id}><input type="checkbox" checked={chosen.includes(track.id)} disabled={sharing} onChange={(event) => choose(event.target.checked ? [...chosen, track.id] : chosen.filter(id => id !== track.id))} /><span><strong>{track.title}</strong><small>{track.artist}{track.youtubeStart !== undefined ? ` · ${formatTime(track.youtubeStart)}–${formatTime(track.youtubeEnd ?? 0)}` : ""}</small></span></label>)}
        {!options.length && <p className="edit-hint">이 목록에는 내보낼 링크 음악이 없어요.</p>}
      </div>
      <p className="edit-hint">다른 mytunes에서 ‘음악 추가 → 음악 링크 → 링크 목록 가져오기’를 선택하세요. 로컬 음악 파일·재생 기록·플레이리스트 구성은 포함하지 않습니다.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="button" className="primary full-width" disabled={!selected.length || sharing} onClick={() => void share()}>{sharing ? <LoaderCircle size={16} className="spin" /> : <Link2 size={16} />}{selected.length}곡 링크로 공유</button>
      {shareUrl && <div className="share-link-result"><label className="form-label">공유 링크<input readOnly value={shareUrl} onFocus={event => event.currentTarget.select()} /></label><p className="edit-hint" role="status">{shareStatus}</p></div>}
      <button type="button" className="secondary full-width link-import-button" disabled={!selected.length || sharing} onClick={download}><Download size={16} />{selected.length}곡 JSON 내보내기</button>
    </Dialog>
  );
}
