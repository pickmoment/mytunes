import { useEffect, useRef, useState } from "react";
import type { PlaybackMedia } from "./youtube-media";

type SegmentLoop = { trackId: string; start: number; end: number };
export function useSegmentLoop(
  currentId: string | undefined,
  playing: boolean,
  getMedia: () => PlaybackMedia | null,
  notify: (message: string) => void,
) {
  const [segmentLoop, setSegmentLoop] = useState<SegmentLoop | null>(null);
  const segmentLoopRef = useRef(segmentLoop);
  segmentLoopRef.current = segmentLoop;
  useEffect(() => {
    if (!playing || !segmentLoop) return;
    let frame = 0;
    const monitor = () => {
      const audio = getMedia();
      if (
        audio &&
        audio.dataset.trackId === segmentLoop.trackId &&
        audio.readyState >= 1 &&
        (audio.currentTime >= segmentLoop.end ||
          audio.currentTime < segmentLoop.start - 0.03)
      ) {
        audio.currentTime = segmentLoop.start;
      }
      frame = requestAnimationFrame(monitor);
    };
    frame = requestAnimationFrame(monitor);
    return () => cancelAnimationFrame(frame);
  }, [playing, segmentLoop, getMedia]);
  function applySegmentLoop(start: number, end: number) {
    const audio = getMedia();
    if (
      !currentId ||
      !audio ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      !Number.isFinite(audio.duration) ||
      start < 0 ||
      end - start < 0.25 ||
      end > audio.duration
    ) {
      notify(
        "A와 B는 곡 안의 시점이어야 하고, B는 A보다 최소 0.25초 뒤여야 해요.",
      );
      return;
    }
    const loop = { trackId: currentId, start, end };
    segmentLoopRef.current = loop;
    setSegmentLoop(loop);
    audio.currentTime = start;

    notify("A–B 구간 반복을 설정했어요.");
  }
  function clearSegmentLoop() {
    segmentLoopRef.current = null;
    setSegmentLoop(null);
  }
  function repeatSegmentLoop() {
    const loop = segmentLoopRef.current,
      audio = getMedia();
    if (loop && audio && loop.trackId === audio.dataset.trackId) {
      audio.currentTime = loop.start;

      void audio
        .play()
        .catch(() => notify("재생 버튼을 눌러 구간 반복을 이어가세요."));
      return true;
    }
    return false;
  }
  return { segmentLoop, applySegmentLoop, clearSegmentLoop, repeatSegmentLoop };
}
