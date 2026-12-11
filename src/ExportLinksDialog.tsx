import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, FileJson, Info, Link2, LoaderCircle, Music2, Play } from "lucide-react";
import type { Playlist, Track } from "./types";
import { exportLinkTracks, isLinkTrack } from "./link-transfer";
import { Dialog, IconButton } from "./ui";
import { formatTime } from "./library";
import "./shared-links.css";
import "./export-links.css";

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
  const [copied, setCopied] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState("");
  const selectAll = useRef<HTMLInputElement>(null);
  function choose(ids: string[]) { setChosen(ids); setShareUrl(""); setShareStatus(""); setCopied(false); setDownloadStatus(""); setError(""); }
  async function copyLink(url: string) {
    try { await navigator.clipboard.writeText(url); setCopied(true); setShareStatus("링크를 복사했어요. 원하는 곳에 붙여 넣어 공유하세요."); }
    catch { setCopied(false); setShareStatus("주소를 선택해 직접 복사해 주세요."); }
  }
  async function share() {
    if (sharing) return;
    setSharing(true); setError(""); setShareStatus(""); setCopied(false);
    try {
      const { createShareUrl } = await import("./share-links");
      const url = await createShareUrl(selected, window.location.href);
      setShareUrl(url);
      await copyLink(url);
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
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = selected.length > 0 && selected.length < options.length;
  }, [selected.length, options.length]);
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
      setDownloadStatus(`${selected.length}곡을 담은 JSON 파일을 내보냈어요.`);
    } catch {
      if (url) URL.revokeObjectURL(url);
      setError("파일을 내보내지 못했어요. 다시 시도해 주세요.");
    }
  }
  return (
    <Dialog title="링크 음악 내보내기" eyebrow="GOOD MUSIC IS MEANT TO BE SHARED" close={close} closeDisabled={sharing} className="shared-music-dialog export-music-dialog">
      <p className="shared-intro">좋아하는 곡을 나누거나, 내 목록을 파일로 간직하세요.</p>
      <label className="export-scope">대상 목록<select disabled={sharing} value={scope} onChange={(event) => { const next = event.target.value; setScope(next); choose(candidates(next).map(track => track.id)); }}>
        <option value="current">현재 보고 있는 목록</option>
        <option value="all">모든 링크 음악</option>
        {!!selectedIds.length && <option value="selected">선택한 음악</option>}
        {playlists.map(list => <option key={list.id} value={`playlist:${list.id}`}>{list.name}</option>)}
      </select></label>
      <div className="shared-selection-bar"><label><input ref={selectAll} type="checkbox" aria-label="내보낼 음악 전체 선택" checked={!!options.length && selected.length === options.length} disabled={sharing || !options.length} onChange={(event) => choose(event.target.checked ? options.map(track => track.id) : [])} /><span>전체 선택 <b>{selected.length}<span> / {options.length}곡</span></b></span></label><small>링크 음악만 표시</small></div>
      <div className="shared-track-list export-track-list" role="group" aria-label="내보낼 링크 음악">
        {options.map(track => <label className="shared-track" key={track.id}><input type="checkbox" aria-label={`${track.title} 내보내기`} checked={chosen.includes(track.id)} disabled={sharing} onChange={(event) => choose(event.target.checked ? [...chosen, track.id] : chosen.filter(id => id !== track.id))} /><span className="shared-track-icon" aria-hidden="true">{track.artwork ? <img src={track.artwork} alt="" /> : track.source === "youtube" ? <Play size={17} /> : <Music2 size={19} />}</span><span className="shared-track-copy"><strong title={track.title}>{track.title}</strong><small>{track.artist}{track.youtubeStart !== undefined ? ` · ${formatTime(track.youtubeStart)}–${formatTime(track.youtubeEnd ?? 0)}` : ""}</small></span></label>)}
        {!options.length && <div className="export-empty"><Music2 size={24} /><strong>내보낼 링크 음악이 없어요</strong><span>다른 목록을 선택하거나 음악 링크를 추가해 주세요.</span></div>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <section className="export-share" aria-label="링크로 공유">
        <div className="export-method-heading"><Link2 size={18} /><div><h3>링크로 가볍게 나누기</h3><p>제목·가수·원본 주소와 직접 수정한 정보를 담아요.</p></div></div>
        <button type="button" className="primary full-width" disabled={!selected.length || sharing} onClick={() => void share()}>{sharing ? <LoaderCircle size={16} className="spin" /> : copied ? <Check size={16} /> : <Link2 size={16} />}{sharing ? "공유 링크 만드는 중" : `${selected.length}곡 링크로 공유`}</button>
        {shareUrl && <div className="export-share-result"><div className="export-copy-field"><input aria-label="공유 링크" readOnly value={shareUrl} onFocus={event => event.currentTarget.select()} /><IconButton label="공유 링크 다시 복사" onClick={() => void copyLink(shareUrl)}><Copy size={16} /></IconButton></div><p role="status">{shareStatus}</p></div>}
      </section>
      <section className="export-file" aria-label="JSON 파일로 저장"><FileJson size={20} /><div><h3>파일로 보관하기</h3><p>태그·좋아요를 포함한 전체 곡 정보</p></div><button type="button" className="secondary" disabled={!selected.length || sharing} onClick={download}><Download size={15} />{selected.length}곡 JSON 내보내기</button></section>
      {downloadStatus && <p className="export-download-status" role="status"><Check size={13} />{downloadStatus}</p>}
      <details className="shared-import-details export-details"><summary><Info size={14} />내보내는 정보 확인하기</summary><p>공유 링크에는 제목과 가수를 항상 담아요. 받는 사람이 원본 정보를 읽은 뒤 공유받은 제목·가수와 수정값을 적용하며, 태그·좋아요는 전달하지 않아요. JSON 파일은 다른 mytunes의 ‘음악 추가 → 음악 링크 → 링크 목록 가져오기’에서 불러올 수 있어요. 로컬 음원 파일·재생 기록·플레이리스트 구성·디자인 설정은 내보내지 않아요.</p></details>
    </Dialog>
  );
}
