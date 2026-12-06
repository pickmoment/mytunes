import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { ListeningHistory, Track } from "./types";
import { storage } from "./storage";
import { YouTubeMedia } from "./youtube-media";
import type { PlaybackMedia } from "./youtube-media";
import { youtubeVideoId } from "./youtube";

type SegmentLoop = { trackId: string; start: number; end: number };
interface PlaybackOptions {
  tracksRef: RefObject<Track[]>;
  results: Track[];
  notify: (message: string) => void;
  onRecord: (tracks: ListeningHistory[]) => void;
  onDuration: (id: string, duration: number) => void;
}

export function usePlayback({
  tracksRef,
  results,
  notify,
  onRecord,
  onDuration,
}: PlaybackOptions) {
  const [queue, setQueue] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [sleepDeadline, setSleepDeadline] = useState<number | null>(null);
  const [sleepSeconds, setSleepSeconds] = useState(0);
  const sleepPausedRef = useRef(false);
  const [segmentLoop, setSegmentLoop] = useState<SegmentLoop | null>(null);
  const segmentLoopRef = useRef(segmentLoop);
  segmentLoopRef.current = segmentLoop;
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<0 | 1 | 2>(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [youtube, setYoutube] = useState<{ media: YouTubeMedia; videoId: string }>();
  const youtubeRef = useRef<YouTubeMedia | null>(null);
  const getMedia = (): PlaybackMedia | null => youtubeRef.current ?? audioRef.current;
  const getMediaElement = useCallback((): PlaybackMedia | null => youtubeRef.current ?? audioRef.current, [youtube]);
  const playRequest = useRef(0);
  const playbackCounted = useRef(false);
  const previousUrl = useRef<string | undefined>(undefined);
  const getAudioElement = useCallback(() => audioRef.current, []);
  useEffect(() => {
    const media = getMedia();
    if (media) {
      media.volume = volume;
      media.muted = muted;
    }
  }, [volume, muted, youtube]);
  useEffect(() => {
    const media = getMedia();
    if (media) media.playbackRate = playbackRate;
    if (audioRef.current) audioRef.current.preservesPitch = true;
  }, [playbackRate, youtube]);
  useEffect(
    () => () => {
      ++playRequest.current;
      youtubeRef.current?.pause();
      if (previousUrl.current?.startsWith("blob:"))
        URL.revokeObjectURL(previousUrl.current);
    },
    [],
  );
  useEffect(() => {
    if (!sleepDeadline) return;
    let fired = false;
    const tick = () => {
      if (fired) return;
      const remaining = Math.max(
        0,
        Math.ceil((sleepDeadline - Date.now()) / 1000),
      );
      setSleepSeconds(remaining);
      if (!remaining) {
        fired = true;
        sleepPausedRef.current = true;
        getMedia()?.pause();
        setPlaying(false);
        setSleepDeadline(null);
        notify("슬립 타이머가 끝나 음악을 일시정지했어요.");
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [sleepDeadline, notify]);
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
  }, [playing, segmentLoop]);
  function setSleepTimer(minutes: number | null) {
    sleepPausedRef.current = false;
    setSleepSeconds(minutes ? minutes * 60 : 0);
    setSleepDeadline(minutes ? Date.now() + minutes * 60000 : null);
    notify(
      minutes
        ? `${minutes}분 후 음악을 일시정지합니다.`
        : "슬립 타이머를 해제했어요.",
    );
  }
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
  function handleEnded() {
    if (sleepPausedRef.current) return;
    const loop = segmentLoopRef.current,
      audio = getMedia();
    if (loop && audio && loop.trackId === audio.dataset.trackId) {
      audio.currentTime = loop.start;

      void audio
        .play()
        .catch(() => notify("재생 버튼을 눌러 구간 반복을 이어가세요."));
      return;
    }
    next(1, true);
  }
  async function startTrack(id: string, ids?: string[]) {
    const track = tracksRef.current.find((t) => t.id === id),
      audio = audioRef.current;
    if (!track || !audio) return;
    const requestId = ++playRequest.current;
    sleepPausedRef.current = false;
    if (id !== getMedia()?.dataset.trackId) {
      segmentLoopRef.current = null;
      setSegmentLoop(null);
    }
    if (ids) setQueue(ids);
    const active = getMedia();
    if (id === active?.dataset.trackId && (youtubeRef.current || audio.src)) {
      if (active.ended) playbackCounted.current = false;
      try {
        await active.play();
      } catch {
        notify("재생하지 못했습니다. 음악 파일 형식이나 링크를 확인해 주세요.");
      }
      return;
    }
    active?.pause();
    setPlaying(false);
    youtubeRef.current = null;
    setYoutube(undefined);
    if (track.source === "youtube") {
      const videoId = youtubeVideoId(track.url || "");
      if (!videoId) {
        notify("올바른 YouTube 영상 주소가 아닙니다. 링크를 다시 추가해 주세요.");
        return;
      }
      audio.removeAttribute("src");
      delete audio.dataset.trackId;
      audio.load();
      if (previousUrl.current?.startsWith("blob:")) URL.revokeObjectURL(previousUrl.current);
      previousUrl.current = undefined;
      const media = new YouTubeMedia(id, track.youtubeStart, track.youtubeEnd);
      media.volume = volume;
      media.muted = muted;
      media.playbackRate = playbackRate;
      youtubeRef.current = media;
      setYoutube({ media, videoId });
      setCurrentId(id);
      setDuration(track.duration);
      playbackCounted.current = false;
      return;
    }
    let blob: Blob | undefined;
    try {
      blob =
        track.blob ??
        (track.source === "local" ? await storage.blob(id) : undefined);
    } catch {
      if (requestId === playRequest.current)
        notify("음악 파일을 읽지 못했습니다. 다시 시도해 주세요.");
      return;
    }
    if (
      requestId !== playRequest.current ||
      !tracksRef.current.some((item) => item.id === id)
    )
      return;
    const source = blob ? URL.createObjectURL(blob) : track.url;
    if (!source) {
      notify("음악 파일을 찾을 수 없습니다.");
      return;
    }
    if (previousUrl.current?.startsWith("blob:"))
      URL.revokeObjectURL(previousUrl.current);
    previousUrl.current = source;
    setCurrentId(id);

    setDuration(track.duration);
    playbackCounted.current = false;
    audio.dataset.trackId = id;
    audio.src = source;
    audio.load();
    audio.defaultPlaybackRate = playbackRate;
    audio.playbackRate = playbackRate;
    audio.preservesPitch = true;
    try {
      await audio.play();
    } catch (error) {
      if (
        requestId === playRequest.current &&
        !(error instanceof DOMException && error.name === "AbortError")
      ) {
        setPlaying(false);
        notify(
          "재생하지 못했습니다. 지원되는 음악 파일인지, 링크가 유효한지 확인해 주세요.",
        );
      }
    }
  }
  async function recordPlayback() {
    const audio = getMedia();
    const id = audio?.dataset.trackId;
    if (
      !id ||
      !audio ||
      audio.paused ||
      audio.readyState < 2 ||
      playbackCounted.current
    )
      return;
    playbackCounted.current = true;
    try {
      onRecord(await storage.recordPlay(id));
    } catch {
      notify(
        "재생횟수를 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.",
      );
    }
  }
  function playResults(random = false) {
    const ids = results.map((t) => t.id);
    if (!ids.length) return;
    if (random) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
    }
    void startTrack(ids[0], ids);
  }
  function next(direction = 1, ended = false) {
    const availableIds = new Set(tracksRef.current.map((track) => track.id));
    const ids = queue.filter((id) => availableIds.has(id));
    if (!ids.length) return;
    if (ended && repeat === 2) {
      const media = getMedia();
      if (media) {
        playbackCounted.current = false;
        media.currentTime = 0;
        void media.play()
          .catch(() => notify("재생 버튼을 눌러 다시 시작해 주세요."));
      }
      return;
    }
    const index = ids.indexOf(currentId || "");
    let nextIndex = index + direction;
    if (shuffle && direction > 0 && ids.length > 1) {
      const choices = ids.filter((id) => id !== currentId);
      void startTrack(choices[Math.floor(Math.random() * choices.length)]);
      return;
    }
    if (ended && nextIndex >= ids.length && repeat === 0) {
      setPlaying(false);
      return;
    }
    nextIndex = (nextIndex + ids.length) % ids.length;
    void startTrack(ids[nextIndex]);
  }
  function togglePlayback() {
    sleepPausedRef.current = false;
    const audio = getMedia();
    if (!currentId) {
      playResults();
      return;
    }
    if (!audio) return;
    if (audio.ended) playbackCounted.current = false;
    if (!audio.paused) audio.pause();
    else
      void audio.play().catch((error) => {
        if (!(error instanceof DOMException && error.name === "AbortError"))
          notify("재생을 시작할 수 없습니다. 파일 또는 링크를 확인해 주세요.");
      });
  }
  function seekBy(delta: number) {
    const audio = getMedia();
    if (!audio?.dataset.trackId || !Number.isFinite(audio.duration)) return;
    seekTo(audio.currentTime + delta);
  }

  function seekTo(time: number) {
    const audio = getMedia();
    if (audio && Number.isFinite(time) && Number.isFinite(audio.duration))
      audio.currentTime = Math.max(0, Math.min(time, audio.duration));
  }
  function clearSegmentLoop() {
    segmentLoopRef.current = null;
    setSegmentLoop(null);
  }
  function removeFromQueue(id: string) {
    setQueue((previous) => previous.filter((value) => value !== id));
    if (getMedia()?.dataset.trackId === id) {
      ++playRequest.current;
      getMedia()?.pause();
      youtubeRef.current = null;
      setYoutube(undefined);
      audioRef.current?.removeAttribute("src");
      if (audioRef.current) delete audioRef.current.dataset.trackId;
      audioRef.current?.load();
      setPlaying(false);
      if (previousUrl.current?.startsWith("blob:"))
        URL.revokeObjectURL(previousUrl.current);
      previousUrl.current = undefined;
      clearSegmentLoop();
      setCurrentId(undefined);
      setDuration(0);
    }
  }
  const mediaEvents = {
    onPlay: () => setPlaying(true),
    onPlaying: () => void recordPlayback(),
    onPause: () => setPlaying(false),
    onDurationChange: () => {
      const audio = getMedia();
      const value = audio?.duration;
      if (value && Number.isFinite(value)) {
        setDuration(value);
        if (audio.dataset.trackId) onDuration(audio.dataset.trackId, value);
      }
    },
    onEnded: () => {
      setPlaying(false);
      handleEnded();
    },
    onError: () => {
      setPlaying(false);
      if (youtubeRef.current?.errorMessage) notify(youtubeRef.current.errorMessage);
      else if (audioRef.current?.getAttribute("src"))
        notify("이 음악을 재생할 수 없습니다. 지원 형식이나 링크 서버의 접근 권한을 확인해 주세요.");
    },
  };
  const latestEvents = useRef(mediaEvents);
  latestEvents.current = mediaEvents;
  useEffect(() => {
    const media = youtube?.media;
    if (!media) return;
    const bindings = {
      play: () => latestEvents.current.onPlay(),
      playing: () => latestEvents.current.onPlaying(),
      pause: () => latestEvents.current.onPause(),
      ended: () => latestEvents.current.onEnded(),
      durationchange: () => latestEvents.current.onDurationChange(),
      error: () => latestEvents.current.onError(),
      ratechange: () => setPlaybackRate(media.playbackRate),
    };
    const listeners = Object.entries(bindings).map(([name, listener]) => {
      const guarded = () => { if (youtubeRef.current === media) listener(); };
      media.addEventListener(name, guarded);
      return () => media.removeEventListener(name, guarded);
    });
    return () => listeners.forEach((remove) => remove());
  }, [youtube]);
  // Native events queued during a switch must not change the video session.
  const audioEvents = {
    onPlay: () => { if (!youtubeRef.current) mediaEvents.onPlay(); },
    onPlaying: () => { if (!youtubeRef.current) mediaEvents.onPlaying(); },
    onPause: () => { if (!youtubeRef.current) mediaEvents.onPause(); },
    onEnded: () => { if (!youtubeRef.current) mediaEvents.onEnded(); },
    onDurationChange: () => { if (!youtubeRef.current) mediaEvents.onDurationChange(); },
    onError: () => { if (!youtubeRef.current) mediaEvents.onError(); },
  };
  return {
    youtube,
    getMediaElement,
    audioRef,
    getAudioElement,
    audioEvents,
    currentId,
    playing,
    queue,
    startTrack,
    playResults,
    next,
    togglePlayback,
    seekBy,
    seekTo,
    removeFromQueue,
    duration,
    volume,
    setVolume,
    muted,
    setMuted,
    shuffle,
    setShuffle,
    repeat,
    setRepeat,
    playbackRate,
    setPlaybackRate,
    sleepDeadline,
    sleepSeconds,
    setSleepTimer,
    segmentLoop,
    applySegmentLoop,
    clearSegmentLoop,
  };
}
export type Playback = ReturnType<typeof usePlayback>;
