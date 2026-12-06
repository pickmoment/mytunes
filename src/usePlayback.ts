import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { ListeningHistory, Track } from "./types";
import { storage } from "./storage";
import { YouTubeMedia } from "./youtube-media";
import type { PlaybackMedia } from "./youtube-media";
import { youtubeVideoId } from "./youtube";
import { readPlaybackSession, writePlaybackSession } from "./playback-session";

type SegmentLoop = { trackId: string; start: number; end: number };
type ResumeOptions = { position: number; counted: boolean };
interface PlaybackOptions {
  ready?: boolean;
  tracksRef: RefObject<Track[]>;
  results: Track[];
  notify: (message: string) => void;
  onRecord: (tracks: ListeningHistory[]) => void;
  onDuration: (id: string, duration: number) => void;
}

export function usePlayback({
  ready = true,
  tracksRef,
  results,
  notify,
  onRecord,
  onDuration,
}: PlaybackOptions) {
  const [savedSession] = useState(readPlaybackSession);
  const restored = useRef(false);
  const lastSaved = useRef(0);
  const lastCheckpoint = useRef(savedSession);
  const pendingSeek = useRef<{ id: string; position: number } | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(savedSession?.playbackRate ?? 1);
  const [sleepDeadline, setSleepDeadline] = useState<number | null>(null);
  const [sleepSeconds, setSleepSeconds] = useState(0);
  const sleepPausedRef = useRef(false);
  const [segmentLoop, setSegmentLoop] = useState<SegmentLoop | null>(null);
  const segmentLoopRef = useRef(segmentLoop);
  segmentLoopRef.current = segmentLoop;
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(savedSession?.volume ?? 0.7);
  const [muted, setMuted] = useState(savedSession?.muted ?? false);
  const [shuffle, setShuffle] = useState(savedSession?.shuffle ?? false);
  const [repeat, setRepeat] = useState<0 | 1 | 2>(savedSession?.repeat ?? 0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [youtube, setYoutube] = useState<{ media: YouTubeMedia; videoId: string }>();
  const youtubeRef = useRef<YouTubeMedia | null>(null);
  const getMedia = (): PlaybackMedia | null => youtubeRef.current ?? audioRef.current;
  const getMediaElement = useCallback((): PlaybackMedia | null => youtubeRef.current ?? audioRef.current, [youtube]);
  const playRequest = useRef(0);
  const playbackCounted = useRef(false);
  const previousUrl = useRef<string | undefined>(undefined);
  const getAudioElement = useCallback(() => audioRef.current, []);
  const sessionState = useRef({ currentId, queue, volume, muted, playbackRate, shuffle, repeat });
  sessionState.current = { currentId, queue, volume, muted, playbackRate, shuffle, repeat };
  const saveCheckpoint = useCallback((force = false, override?: PlaybackMedia | null) => {
    if (!restored.current) return;
    const now = Date.now();
    if (!force && now - lastSaved.current < 1000) return;
    const state = sessionState.current;
    const media = override ?? youtubeRef.current ?? audioRef.current;
    const matching = !!state.currentId && media?.dataset.trackId === state.currentId;
    const waiting = pendingSeek.current && pendingSeek.current.id === state.currentId ? pendingSeek.current.position : undefined;
    const previous = lastCheckpoint.current && lastCheckpoint.current.currentId === state.currentId ? lastCheckpoint.current.position : 0;
    const position = state.currentId ? waiting ?? (matching ? media.currentTime : previous) : 0;
    const snapshot = {
      version: 1 as const, ...state,
      position: Number.isFinite(position) ? Math.max(0, position) : 0,
      counted: !!state.currentId && playbackCounted.current,
      ended: matching && media.ended,
    };
    lastSaved.current = now;
    lastCheckpoint.current = snapshot;
    writePlaybackSession(snapshot);
  }, []);
  const applyPendingSeek = () => {
    const pending = pendingSeek.current, audio = audioRef.current;
    if (!pending || !audio || audio.dataset.trackId !== pending.id || audio.readyState < 1 || !Number.isFinite(audio.duration)) return;
    try {
      audio.currentTime = Math.min(pending.position, Math.max(0, audio.duration - 0.05));
      pendingSeek.current = null;
      saveCheckpoint(true);
    } catch { /* Some browsers need loadedmetadata before seeking. */ }
  };
  useEffect(() => {
    if (!ready || restored.current) return;
    const saved = savedSession;
    const track = tracksRef.current.find(track => track.id === saved?.currentId);
    const known = new Set(tracksRef.current.filter(track => !track.hidden).map(track => track.id));
    const ids = (saved?.queue ?? []).filter(id => known.has(id));
    if (!track) {
      restored.current = true;
      setQueue(ids);
      return;
    }
    let active = true;
    if (!ids.includes(track.id)) ids.unshift(track.id);
    const position = saved!.ended ? 0 : Math.min(saved!.position, track.duration > 0 ? Math.max(0, track.duration - 0.05) : Infinity);
    void startTrack(track.id, ids, { position, counted: !saved!.ended && saved!.counted }).then(() => {
      if (active) restored.current = true;
    });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => {
    saveCheckpoint(true);
  }, [currentId, queue, volume, muted, playbackRate, shuffle, repeat, youtube, saveCheckpoint]);
  useEffect(() => {
    const save = () => saveCheckpoint(true);
    window.addEventListener("pagehide", save);
    window.addEventListener("beforeunload", save);
    document.addEventListener("visibilitychange", save);
    return () => {
      window.removeEventListener("pagehide", save);
      window.removeEventListener("beforeunload", save);
      document.removeEventListener("visibilitychange", save);
    };
  }, [saveCheckpoint]);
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
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      saveCheckpoint(true, youtubeRef.current ?? audio);
      ++playRequest.current;
      youtubeRef.current?.pause();
      audio?.pause();
      if (previousUrl.current?.startsWith("blob:")) URL.revokeObjectURL(previousUrl.current);
    };
  }, [saveCheckpoint]);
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
  async function startTrack(id: string, ids?: string[], resume?: ResumeOptions) {
    if (!resume) restored.current = true;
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
    if (!resume && id === active?.dataset.trackId && (youtubeRef.current || audio.src)) {
      if (active.ended) playbackCounted.current = false;
      try {
        await active.play();
      } catch {
        notify("재생하지 못했습니다. 음악 파일 형식이나 링크를 확인해 주세요.");
      }
      return;
    }
    active?.pause();
    pendingSeek.current = null;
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
      if (resume) { media.pause(); media.currentTime = resume.position; }
      youtubeRef.current = media;
      setYoutube({ media, videoId });
      setCurrentId(id);
      setDuration(track.duration);
      playbackCounted.current = resume?.counted ?? false;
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
    playbackCounted.current = resume?.counted ?? false;
    if (resume) pendingSeek.current = { id, position: resume.position };
    audio.dataset.trackId = id;
    audio.src = source;
    audio.load();
    audio.defaultPlaybackRate = playbackRate;
    audio.playbackRate = playbackRate;
    audio.preservesPitch = true;
    if (resume) {
      try { audio.currentTime = resume.position; } catch { /* Retry when metadata arrives. */ }
      applyPendingSeek();
      return;
    }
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
    const ids = results.filter(t => !t.hidden).map((t) => t.id);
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
    const availableIds = new Set(tracksRef.current.filter(track => !track.hidden).map((track) => track.id));
    const ids = queue.filter((id) => availableIds.has(id));
    if (!ids.length) return;
    if (ended && repeat === 2 && availableIds.has(currentId || "")) {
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
    const previousIndex = queue.indexOf(currentId || "");
    const adjacent = direction > 0
      ? queue.slice(previousIndex + 1).find(id => availableIds.has(id))
      : queue.slice(0, Math.max(0, previousIndex)).reverse().find(id => availableIds.has(id));
    let nextIndex = index >= 0 ? index + direction : adjacent ? ids.indexOf(adjacent) : direction > 0 ? ids.length : -1;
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
    saveCheckpoint(true);
  }
  function clearSegmentLoop() {
    segmentLoopRef.current = null;
    setSegmentLoop(null);
  }
  function removeFromQueue(id: string) {
    setQueue((previous) => previous.filter((value) => value !== id));
    if (getMedia()?.dataset.trackId === id) {
      ++playRequest.current;
      pendingSeek.current = null;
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
    onPlaying: () => { void recordPlayback(); saveCheckpoint(true); },
    onPause: () => { setPlaying(false); saveCheckpoint(true); },
    onTimeUpdate: () => saveCheckpoint(),
    onSeeked: () => saveCheckpoint(true),
    onLoadedMetadata: applyPendingSeek,
    onDurationChange: () => {
      if (!youtubeRef.current) applyPendingSeek();
      const audio = getMedia();
      const value = audio?.duration;
      if (value && Number.isFinite(value)) {
        setDuration(value);
        if (audio.dataset.trackId) onDuration(audio.dataset.trackId, value);
      }
    },
    onEnded: () => {
      saveCheckpoint(true);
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
      timeupdate: () => latestEvents.current.onTimeUpdate(),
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
    onTimeUpdate: () => { if (!youtubeRef.current) mediaEvents.onTimeUpdate(); },
    onSeeked: () => { if (!youtubeRef.current) mediaEvents.onSeeked(); },
    onLoadedMetadata: () => { if (!youtubeRef.current) mediaEvents.onLoadedMetadata(); },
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
