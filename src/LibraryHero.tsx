import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Activity, AudioLines, Disc3, ListMusic, Music2, Plus } from "lucide-react";
import { markerTitleAt, trackMarkers } from "./markers";
import type { Track } from "./types";
import { IconButton } from "./ui";
import { useAudioPosition } from "./useAudioPosition";
import type { PlaybackMedia } from "./youtube-media";

const PREFERENCE_KEY = "mytunes-library-hero-current-track";

function HeroScrollingText({ text }: { text: string }) {
  const viewport = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const [distance, setDistance] = useState(0);

  useLayoutEffect(() => {
    const outer = viewport.current!;
    const inner = content.current!;
    outer.scrollLeft = 0;
    const measure = () => setDistance(Math.max(0, Math.ceil(
      inner.getBoundingClientRect().width - outer.getBoundingClientRect().width,
    )));
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [text]);

  return <span ref={viewport} className="hero-scroll-text" data-overflow={distance > 0 ? "" : undefined}
    tabIndex={distance > 0 ? 0 : undefined} onBlur={event => { event.currentTarget.scrollLeft = 0; }} style={distance > 0 ? {
      "--hero-scroll-offset": `-${distance}px`,
      "--hero-scroll-duration": `${Math.max(5, distance / 44 + 2)}s`,
    } as CSSProperties : undefined}>
    <span ref={content} key={text}>{text}</span>
  </span>;
}

function CurrentTrack({ track, getMedia }: {
  track: Track;
  getMedia: () => PlaybackMedia | null;
}) {
  const position = useAudioPosition(getMedia);
  const matching = getMedia()?.dataset.trackId === track.id;
  const marker = matching ? markerTitleAt(trackMarkers(track), position) : undefined;
  return <>
    {track.artwork && <img className="hero-track-backdrop" src={track.artwork} alt="" aria-hidden="true" />}
    <div className="hero-track">
      <div className="hero-track-title">
        <h1 title={track.title}><HeroScrollingText text={track.title} /></h1>
        {track.artist && <p className="hero-track-artist" title={track.artist}><HeroScrollingText text={track.artist} /></p>}
      </div>
      {marker && <p className="hero-track-marker" title={marker}><HeroScrollingText text={marker} /></p>}
    </div>
  </>;
}

export default function LibraryHero({ track, getMedia, trackCount, bpmCount, playlistCount, addDisabled, onAdd }: {
  track?: Track;
  getMedia: () => PlaybackMedia | null;
  trackCount: number;
  bpmCount: number;
  playlistCount: number;
  addDisabled: boolean;
  onAdd: () => void;
}) {
  const [showTrack, setShowTrack] = useState(() => {
    try { return localStorage.getItem(PREFERENCE_KEY) === "true"; }
    catch { return false; }
  });
  return <section className="library-intro library-hero" aria-label={showTrack ? "현재 곡" : "내 음악 컬렉션"}>
    <IconButton className="hero-mode-toggle" label="현재 곡 정보 표시" aria-pressed={showTrack}
      title={showTrack ? "라이브러리 요약 보기" : "현재 곡 정보 표시"} onClick={() => {
        const next = !showTrack;
        setShowTrack(next);
        try { localStorage.setItem(PREFERENCE_KEY, String(next)); }
        catch { /* The selected view is still usable without local storage. */ }
      }}><Disc3 size={17} aria-hidden="true" /></IconButton>
    {showTrack && (track ? <CurrentTrack track={track} getMedia={getMedia} /> : (
      <div className="hero-track">
        <h1>선택된 곡이 없어요</h1>
      </div>
    ))}
    {!showTrack && <>
      <span className="intro-mark" aria-hidden="true"><AudioLines size={20} /></span>
      <div className="intro-copy">
        <span className="intro-eyebrow">MY COLLECTION</span>
        <h1>내 음악, 나만의 흐름<span>.</span></h1>
        <div className="intro-metrics" role="group" aria-label="라이브러리 요약">
          <span><Music2 size={12} /><strong>{trackCount}</strong>곡</span>
          <span><Activity size={12} />BPM <strong>{bpmCount}</strong>곡</span>
          <span><ListMusic size={12} />목록 <strong>{playlistCount}</strong>개</span>
        </div>
      </div>
      <div className="intro-record-art" aria-hidden="true">
        <div className="intro-record"><span className="intro-record-label"><AudioLines size={12} /><small>mytunes</small></span></div>
        <div className="intro-sleeve"><strong>IN YOUR<br />OWN</strong><i>rhythm.</i><span>MYTUNES</span></div>
      </div>
    </>}
    <button type="button" className="primary add-main" onClick={onAdd} disabled={addDisabled}><Plus size={16} />음악 추가</button>
  </section>;
}
