import { useEffect, useRef, useState } from "react";
import { ExternalLink, Square } from "lucide-react";
import type { YouTubeAPIPlayer } from "./youtube-media";
import { YouTubeMedia } from "./youtube-media";
import "./youtube.css";

type YouTubeAPI = {
  Player: new (element: HTMLElement, options: {
    width: string;
    height: string;
    videoId: string;
    playerVars: Record<string, string | number>;
    events: {
      onReady(event: { target: YouTubeAPIPlayer }): void;
      onStateChange(event: { data: number }): void;
      onPlaybackRateChange(): void;
      onAutoplayBlocked(): void;
      onError(event: { data: number }): void;
    };
  }) => YouTubeAPIPlayer;
};
declare global {
  interface Window {
    YT?: YouTubeAPI;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let apiRequest: Promise<YouTubeAPI> | undefined;
function loadYouTubeAPI(): Promise<YouTubeAPI> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiRequest) return apiRequest;
  apiRequest = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const previousReady = window.onYouTubeIframeAPIReady;
    const cleanup = () => {
      clearTimeout(timeout);
      script.onerror = null;
      window.onYouTubeIframeAPIReady = previousReady;
    };
    const fail = () => {
      cleanup();
      script.remove();
      apiRequest = undefined;
      reject(new Error("YouTube에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요."));
    };
    const timeout = setTimeout(fail, 20000);
    window.onYouTubeIframeAPIReady = () => {
      cleanup();
      previousReady?.();
      if (window.YT?.Player) resolve(window.YT);
      else fail();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    document.head.append(script);
  });
  return apiRequest;
}
const errorMessage = (code: number) => {
  if (code === 101 || code === 150) return "이 영상은 외부 재생이 허용되지 않아요. YouTube에서 열어 주세요.";
  if (code === 100) return "삭제되었거나 비공개인 영상입니다. YouTube에서 확인해 주세요.";
  if (code === 153) return "YouTube에서 재생 환경을 확인하지 못했어요. YouTube에서 열어 주세요.";
  return "이 영상을 재생할 수 없어요. YouTube에서 확인하거나 다른 영상을 선택해 주세요.";
};

export default function YouTubePlayer({ media, videoId, title, onStop }: {
  media: YouTubeMedia;
  videoId: string;
  title: string;
  onStop: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = panel.current!;
    const update = () => {
      const height = element.getBoundingClientRect().height;
      if (height) document.documentElement.style.setProperty("--youtube-panel-height", `${height}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--youtube-panel-height");
    };
  }, []);
  const titleRef = useRef(title);
  titleRef.current = title;
  useEffect(() => {
    host.current?.querySelector("iframe")?.setAttribute("title", `YouTube 영상: ${title}`);
  }, [title]);
  const [message, setMessage] = useState("YouTube 영상을 불러오고 있어요.");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let player: YouTubeAPIPlayer | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let readyTimeout: ReturnType<typeof setTimeout> | undefined;
    const root = host.current!;
    const mount = document.createElement("div");
    root.append(mount);
    setMessage("YouTube 영상을 불러오고 있어요.");
    const fail = (text: string) => {
      if (!active) return;
      clearTimeout(readyTimeout);
      setMessage(text);
      media.fail(text);
    };
    void loadYouTubeAPI().then((api) => {
      if (!active) return;
      readyTimeout = setTimeout(() => fail("영상을 불러오지 못했어요. 다시 시도하거나 YouTube에서 열어 주세요."), 20000);
      player = new api.Player(mount, {
        width: "100%", height: "100%", videoId,
        playerVars: { playsinline: 1, controls: 1, origin: window.location.origin, autoplay: 0 },
        events: {
          onReady: ({ target }) => {
            if (!active) return;
            clearTimeout(readyTimeout);
            root.querySelector("iframe")?.setAttribute("title", `YouTube 영상: ${titleRef.current}`);
            setMessage("");
            media.attach(target);
            timer = setInterval(() => media.poll(), 250);
          },
          onStateChange: ({ data }) => {
            if (!active) return;
            if (data === 1) setMessage("");
            media.changeState(data);
          },
          onPlaybackRateChange: () => { if (active) media.changeRate(); },
          onAutoplayBlocked: () => {
            if (!active) return;
            media.changeState(2);
            setMessage("영상의 재생 버튼을 눌러 시작해 주세요.");
          },
          onError: ({ data }) => fail(errorMessage(data)),
        },
      });
    }).catch((error: Error) => fail(error.message));
    return () => {
      active = false;
      clearTimeout(readyTimeout);
      clearInterval(timer);
      media.detach();
      player?.destroy();
      root.replaceChildren();
    };
  }, [media, videoId, attempt]);
  return (
    <section ref={panel} className="youtube-panel" aria-label="YouTube 영상 플레이어">
      <div className="youtube-heading">
        <strong>YouTube</strong>
        <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer">YouTube에서 열기 <ExternalLink size={13} /></a>
        <button type="button" className="icon-button" aria-label="영상 재생 종료" onClick={onStop}><Square size={14} /></button>
      </div>
      <div className="youtube-video" ref={host} />
      {message && <p className="youtube-message" role="status">{message} {media.errorMessage && <button type="button" onClick={() => { void media.play(); setAttempt((value) => value + 1); }}>다시 시도</button>}</p>}
    </section>
  );
}
