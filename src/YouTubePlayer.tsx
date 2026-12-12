import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { ExternalLink, GripHorizontal, PanelBottom, PictureInPicture2, RotateCcw, X } from "lucide-react";
import type { YouTubeAPIPlayer } from "./youtube-media";
import { YouTubeMedia } from "./youtube-media";
import { useFloatingYouTube } from "./useFloatingYouTube";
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
export const youtubeErrorMessage = (code: number, hostname = window.location.hostname) => {
  if (code === 2) return "YouTube 영상 주소가 올바르지 않아요. 링크를 확인해 주세요.";
  if (code === 5) return "브라우저에서 이 영상을 재생하지 못했어요. 다시 시도하거나 YouTube에서 열어 주세요.";
  if (code === 101 || code === 150) return hostname === "127.0.0.1"
    ? "127.0.0.1 주소에서는 YouTube가 일부 영상의 재생을 제한할 수 있어요. 같은 포트의 localhost 주소로 열어 보세요. 두 주소의 라이브러리는 별도로 저장됩니다."
    : "YouTube가 현재 사이트에서 이 영상의 재생을 허용하지 않아요. 접속 주소나 영상별 재생 조건에 따라 달라질 수 있어요. 로컬 주소라면 배포 사이트에서도 확인해 주세요.";
  if (code === 100) return "삭제되었거나 비공개인 영상입니다. YouTube에서 확인해 주세요.";
  if (code === 153) return "YouTube에서 재생 환경을 확인하지 못했어요. YouTube에서 열어 주세요.";
  return "이 영상을 재생할 수 없어요. YouTube에서 확인하거나 다른 영상을 선택해 주세요.";
};

export type YouTubePlayerControls = { toggleDock: () => void };
export default function YouTubePlayer({ media, videoId, title, onStop, dockTarget, controlsRef, onDockChange }: {
  media: YouTubeMedia;
  videoId: string;
  title: string;
  onStop: () => void;
  dockTarget: RefObject<HTMLDivElement | null>;
  controlsRef?: RefObject<YouTubePlayerControls | null>;
  onDockChange?: (docked: boolean) => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const floating = useFloatingYouTube(panel, host, dockTarget);
  useEffect(() => {
    if (controlsRef) controlsRef.current = { toggleDock: floating.toggleDock };
    return () => { if (controlsRef) controlsRef.current = null; };
  });
  useEffect(() => { onDockChange?.(floating.docked); }, [floating.docked, onDockChange]);
  const titleRef = useRef(title);
  titleRef.current = title;
  useEffect(() => {
    host.current?.querySelector("iframe")?.setAttribute("title", `YouTube 영상: ${title}`);
  }, [title]);
  const [message, setMessage] = useState("YouTube 영상을 불러오고 있어요.");
  const [attempt, setAttempt] = useState(0);
  const [failureCode, setFailureCode] = useState<number>();
  const selection = useRef({ media, videoId });
  selection.current = { media, videoId };
  const readyPlayer = useRef<YouTubeAPIPlayer | undefined>(undefined);
  const attached = useRef<YouTubeMedia | undefined>(undefined);
  const loadedVideo = useRef<string | undefined>(undefined);
  function connect(player: YouTubeAPIPlayer, reload: boolean) {
    const next = selection.current;
    if (attached.current === next.media && loadedVideo.current === next.videoId) return;
    attached.current?.detach();
    attached.current = next.media;
    loadedVideo.current = next.videoId;
    setFailureCode(undefined);
    if (reload) setMessage("YouTube 영상을 불러오고 있어요.");
    next.media.attach(player, reload ? next.videoId : undefined);
  }
  useEffect(() => {
    if (readyPlayer.current) connect(readyPlayer.current, true);
  }, [media, videoId]);
  useEffect(() => {
    let active = true;
    let player: YouTubeAPIPlayer | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let readyTimeout: ReturnType<typeof setTimeout> | undefined;
    const root = host.current!;
    const mount = document.createElement("div");
    root.append(mount);
    setMessage("YouTube 영상을 불러오고 있어요.");
    setFailureCode(undefined);
    const currentMedia = () => attached.current === selection.current.media ? attached.current : undefined;
    const fail = (text: string, code?: number) => {
      if (!active) return;
      clearTimeout(readyTimeout);
      setMessage(text);
      setFailureCode(code);
      selection.current.media.fail(text);
    };
    void loadYouTubeAPI().then((api) => {
      if (!active) return;
      const initial = selection.current;
      readyTimeout = setTimeout(() => fail("영상을 불러오지 못했어요. 다시 시도하거나 YouTube에서 열어 주세요."), 20000);
      player = new api.Player(mount, {
        width: "100%", height: "100%", videoId: initial.videoId,
        playerVars: { playsinline: 1, controls: 1, loop: 0, origin: window.location.origin, autoplay: 0, ...(initial.media.start + initial.media.currentTime > 0 ? { start: Math.floor(initial.media.start + initial.media.currentTime) } : {}), ...(initial.media.stop !== undefined ? { end: initial.media.stop } : {}) },
        events: {
          onReady: ({ target }) => {
            if (!active) return;
            clearTimeout(readyTimeout);
            readyPlayer.current = target;
            root.querySelector("iframe")?.setAttribute("title", `YouTube 영상: ${titleRef.current}`);
            setMessage("");
            connect(target, selection.current.media !== initial.media || selection.current.videoId !== initial.videoId);
            timer = setInterval(() => currentMedia()?.poll(), 250);
          },
          onStateChange: ({ data }) => {
            if (!active) return;
            const transport = currentMedia();
            transport?.changeState(data);
            if (data === 1 && transport?.readyState === 4) setMessage("");
          },
          onPlaybackRateChange: () => { if (active && currentMedia()?.readyState === 4) currentMedia()?.changeRate(); },
          onAutoplayBlocked: () => {
            if (!active) return;
            currentMedia()?.changeState(2);
            setMessage("영상의 재생 버튼을 눌러 시작해 주세요.");
          },
          onError: ({ data }) => fail(youtubeErrorMessage(data), data),
        },
      });
    }).catch((error: Error) => fail(error.message));
    return () => {
      active = false;
      clearTimeout(readyTimeout);
      clearInterval(timer);
      attached.current?.detach();
      attached.current = undefined;
      readyPlayer.current = undefined;
      loadedVideo.current = undefined;
      player?.destroy();
      root.replaceChildren();
    };
  }, [attempt]);

  return (
    <section ref={panel} className={`youtube-panel${floating.adjusting ? " is-adjusting" : ""}${media.errorMessage ? " has-error" : ""}`} style={floating.style} data-placement={floating.docked ? "dock" : "floating"} aria-label="YouTube 영상 플레이어">
      <div className="youtube-heading">
        <button type="button" className="youtube-move-handle" aria-label="영상 위치 이동" title="드래그하여 이동 · 방향키로 이동" {...floating.moveHandle}><GripHorizontal size={16} /></button>
        <button type="button" aria-label={floating.docked ? "영상 자유 배치" : "영상을 파형 영역에 배치"} title={floating.docked ? "자유 배치" : "파형 영역에 배치"} aria-pressed={floating.docked} onClick={floating.toggleDock}>{floating.docked ? <PictureInPicture2 size={13} /> : <PanelBottom size={13} />}</button>
        <button type="button" aria-label="영상 위치와 크기 초기화" title="위치와 크기 초기화" onClick={floating.reset}><RotateCcw size={12} /></button>
        <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer" aria-label="YouTube에서 열기" title="YouTube에서 열기"><ExternalLink size={13} /></a>
        <button type="button" aria-label="영상 재생 종료" title="영상 재생 종료" onClick={onStop}><X size={14} /></button>
      </div>
      <div className="youtube-video" ref={host} />
      {message && <div className="youtube-message" role="status" data-error-code={failureCode}>
        <p className="youtube-message-full">{message}</p>
        {media.errorMessage && <>
          <p className="youtube-message-compact">{failureCode === 101 || failureCode === 150 ? window.location.hostname === "127.0.0.1" ? "localhost 주소로 열어 보세요" : "현재 환경에서 재생이 제한돼요" : failureCode === 100 ? "삭제되었거나 비공개인 영상이에요" : "영상을 재생할 수 없어요"}</p>
          <div className="youtube-error-actions"><a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer">YouTube에서 열기<ExternalLink size={11} /></a>
            {![2, 100].includes(failureCode ?? 0) && <button type="button" onClick={() => { void media.play(); setAttempt((value) => value + 1); }}>다시 시도</button>}
          </div>
        </>}
      </div>}
      {!floating.docked && <button type="button" className="youtube-resize-handle" aria-label="영상 크기 조절" title="드래그하여 크기 조절 · 방향키로 조절" {...floating.resizeHandle}><span /></button>}
    </section>
  );
}
