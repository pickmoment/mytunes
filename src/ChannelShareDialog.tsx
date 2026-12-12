import { useRef, useState } from "react";
import { Check, Copy, Link2, LoaderCircle, Plus, Youtube } from "lucide-react";
import { Dialog, IconButton } from "./ui";
import { channelIdentity, loadYouTubeChannels, sameYouTubeChannel, saveYouTubeChannels } from "./youtube-channels";
import type { YouTubeChannel } from "./youtube-channels";
import { createChannelShareUrl, readChannelShareHash, uniqueSharedChannels } from "./channel-share";
import "./shared-links.css";
import "./export-links.css";
import "./channel-share.css";

type Props = { mode: "send"; channels: YouTubeChannel[]; close: () => void } |
  { mode: "receive"; hash: string; close: () => void; onImported: (count: number) => void };

function ChannelChoices({ channels, chosen, choose, existing = [], disabled = false }: {
  channels: YouTubeChannel[];
  chosen: string[];
  choose: (keys: string[]) => void;
  existing?: YouTubeChannel[];
  disabled?: boolean;
}) {
  const available = channels.filter(channel => !existing.some(item => sameYouTubeChannel(item, channel)));
  const selected = available.filter(channel => chosen.includes(channelIdentity(channel)));
  return <>
    <div className="shared-selection-bar">
      <label><input type="checkbox" aria-label="공유 채널 전체 선택" checked={!!available.length && selected.length === available.length} disabled={disabled || !available.length}
        ref={element => { if (element) element.indeterminate = selected.length > 0 && selected.length < available.length; }}
        onChange={event => choose(event.target.checked ? available.map(channelIdentity) : [])} />전체 선택 <b>{selected.length} / {channels.length}개</b></label>
      {available.length < channels.length && <small>이미 등록됨 {channels.length - available.length}개</small>}
    </div>
    <div className="shared-track-list" role="group" aria-label="공유 채널 목록">{channels.map(channel => {
      const duplicate = existing.some(item => sameYouTubeChannel(item, channel));
      const key = channelIdentity(channel);
      return <label className={`shared-track ${duplicate ? "is-added" : ""}`} key={key}>
        <input type="checkbox" aria-label={`${channel.name} 선택`} checked={!duplicate && chosen.includes(key)} disabled={disabled || duplicate} onChange={event => choose(event.target.checked ? [...chosen, key] : chosen.filter(item => item !== key))} />
        <span className="shared-track-icon" aria-hidden="true"><Youtube size={18} /></span>
        <span className="shared-track-copy"><strong>{channel.name}</strong><small>{decodeURIComponent(channel.url)}</small></span>
        {duplicate && <span className="shared-added"><Check size={12} />등록됨</span>}
      </label>;
    })}</div>
  </>;
}

function SendChannels({ channels, close }: Extract<Props, { mode: "send" }>) {
  const [options] = useState(() => uniqueSharedChannels(channels));
  const [chosen, setChosen] = useState(() => options.map(channelIdentity));
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [copying, setCopying] = useState(false);
  const pending = useRef(false);
  const selected = options.filter(channel => chosen.includes(channelIdentity(channel)));
  async function copy(value: string) {
    if (pending.current) return;
    pending.current = true; setCopying(true); setError("");
    try { await navigator.clipboard.writeText(value); setStatus("링크를 복사했어요. 원하는 곳에 붙여 넣어 공유하세요."); }
    catch { setStatus("링크를 선택해 직접 복사해 주세요."); }
    finally { pending.current = false; setCopying(false); }
  }
  function share() {
    if (pending.current) return;
    try {
      const value = createChannelShareUrl(selected, window.location.href);
      setUrl(value); setError("");
      void copy(value);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "공유 링크를 만들지 못했어요."); }
  }
  return <Dialog title="관심 채널 공유" eyebrow="SHARE YOUR CHANNELS" close={close} closeDisabled={copying} className="shared-music-dialog channel-share-dialog">
    <p className="shared-intro">선택한 채널 중 공유할 채널을 골라 링크로 전달하세요.</p>
    <ChannelChoices channels={options} chosen={chosen} disabled={copying} choose={keys => { setChosen(keys); setUrl(""); setError(""); setStatus(""); }} />
    <p className="shared-safety">채널 이름·주소만 공유합니다. API 키와 영상 목록·재생 기록은 포함하지 않아요.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="primary full-width" disabled={!selected.length || copying} onClick={share}>{copying ? <LoaderCircle size={16} className="spin" /> : <Link2 size={16} />}{selected.length}개 채널 링크로 공유</button>
    {url && <div className="export-share-result"><div className="export-copy-field"><input aria-label="채널 공유 링크" readOnly value={url} onFocus={event => event.currentTarget.select()} /><IconButton label="채널 공유 링크 다시 복사" disabled={copying} onClick={() => void copy(url)}><Copy size={16} /></IconButton></div><p role="status">{status}</p></div>}
  </Dialog>;
}

function ReceiveChannels({ hash, close, onImported }: Extract<Props, { mode: "receive" }>) {
  const [initial] = useState(() => {
    try { return { channels: readChannelShareHash(hash), existing: loadYouTubeChannels(), error: "" }; }
    catch (failure) { return { channels: [] as YouTubeChannel[], existing: [] as YouTubeChannel[], error: failure instanceof Error ? failure.message : "채널 목록을 읽지 못했어요." }; }
  });
  const [chosen, setChosen] = useState(() => initial.channels.map(channelIdentity));
  const [error, setError] = useState(initial.error);
  const available = initial.channels.filter(channel => !initial.existing.some(item => sameYouTubeChannel(item, channel)));
  const selected = available.filter(channel => chosen.includes(channelIdentity(channel)));
  function add() {
    if (!selected.length || initial.error) return;
    try {
      // Re-read at confirmation so registrations made meanwhile are retained.
      const existing = loadYouTubeChannels();
      const incoming = uniqueSharedChannels(selected, existing);
      if (incoming.length) saveYouTubeChannels([...existing, ...incoming]);
      onImported(incoming.length);
    } catch { setError("채널을 등록하지 못했어요. 브라우저 저장 공간과 권한을 확인해 주세요."); }
  }
  return <Dialog title="공유받은 채널 등록" eyebrow="CHANNELS FOR YOU" close={close} className="shared-music-dialog channel-share-dialog">
    <p className="shared-intro">관심 있는 채널을 골라 내 목록에 등록하세요.</p>
    {!initial.error && <ChannelChoices channels={initial.channels} existing={initial.existing} chosen={chosen} choose={setChosen} />}
    {!initial.error && !available.length && <p className="shared-complete"><Check size={15} />모든 채널이 이미 등록되어 있어요.</p>}
    <p className="shared-safety">등록만으로 API를 호출하지 않습니다. 영상은 내 API 키를 설정한 뒤 새로고침하면 조회해요.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="dialog-actions shared-actions"><button className="secondary" onClick={close}>닫기</button><button className="primary" disabled={!selected.length || !!initial.error} onClick={add}><Plus size={16} />{selected.length}개 채널 등록</button></div>
  </Dialog>;
}

export default function ChannelShareDialog(props: Props) {
  return props.mode === "send" ? <SendChannels {...props} /> : <ReceiveChannels {...props} />;
}
