import { adjacentMarker, trackMarkers } from "./markers";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { ListeningHistory, Track } from "./types";
import { storage } from "./storage";
import { YouTubeMedia } from "./youtube-media";
import type { PlaybackMedia } from "./youtube-media";
import { youtubeVideoId } from "./youtube";
import { isChannelTrack } from "./youtube-channels";
import { readPlaybackSession } from "./playback-session";
import { usePlaybackSession } from "./usePlaybackSession";
import type { ResumeOptions } from "./usePlaybackSession";
import { useSleepTimer } from "./useSleepTimer";
import { useSegmentLoop } from "./useSegmentLoop";
import { normalizeDropboxUrl } from "./dropbox";
import { LocalFileAccessError, requestLinkedAudioAccess } from "./local-files";
import { useMediaSession } from "./useMediaSession";

interface PlaybackOptions {
  ready?: boolean;
  tracksRef: RefObject<Track[]>;
  results: Track[];
  notify: (message: string, duration?: number) => void;
  onRecord: (tracks: ListeningHistory[]) => void;
  onDuration: (id: string, duration: number) => void;
  shouldRecord?: (track: Track) => boolean;
}

export function usePlayback({
  ready = true,
  tracksRef,
  results,
  notify,
  onRecord,
  onDuration,
  shouldRecord,
}: PlaybackOptions) {
  const [savedSession] = useState(readPlaybackSession);
  const [queue, setQueue] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [localFileAccess, setLocalFileAccess] = useState<{ error: LocalFileAccessError; trackId: string; resume?: ResumeOptions }>();
  const [rates, setRates] = useState(() => ({
    music: savedSession?.playbackRate ?? 1,
    channel: savedSession?.channelPlaybackRate ?? savedSession?.playbackRate ?? 1,
  }));
  const ratesRef = useRef(rates);
  const [videoRate, setVideoRate] = useState<{ media: YouTubeMedia; rate: number }>();
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(savedSession?.volume ?? 0.7);
  const [muted, setMuted] = useState(savedSession?.muted ?? false);
  function adjustVolume(delta: number) {
    setVolume((previous) => Math.max(0, Math.min(1, Math.round((previous + delta) * 100) / 100)));
    setMuted(false);
  }
  const [shuffle, setShuffle] = useState(savedSession?.shuffle ?? false);
  const [repeat, setRepeat] = useState<0 | 1 | 2>(savedSession?.repeat ?? 0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [youtube, setYoutube] = useState<{ media: YouTubeMedia; videoId: string }>();
  const youtubeRef = useRef<YouTubeMedia | null>(null);
  const getMedia = useCallback((): PlaybackMedia | null => youtubeRef.current ?? audioRef.current, []);
  const getMediaElement = useCallback((): PlaybackMedia | null => youtubeRef.current ?? audioRef.current, [youtube]);
  const currentTrack = tracksRef.current.find(track => track.id === currentId);
  const appliedVideoRate = videoRate && videoRate.media === youtube?.media ? videoRate.rate : youtube?.media.playbackRate;
  const playbackRate = appliedVideoRate ?? rates[isChannelTrack(currentTrack) ? "channel" : "music"];
  const rememberPlaybackRate = useCallback((track: Track | undefined, rate: number) => {
    const group = isChannelTrack(track) ? "channel" : "music";
    if (ratesRef.current[group] === rate) return;
    const next = { ...ratesRef.current, [group]: rate };
    ratesRef.current = next;
    setRates(next);
  }, []);
  function setPlaybackRate(rate: number) {
    const media = getMedia();
    const loadedId = media?.dataset.trackId;
    const track = loadedId ? tracksRef.current.find(track => track.id === loadedId) : currentTrack;
    rememberPlaybackRate(track, rate);
    if (!media || !loadedId) return;
    if (media === audioRef.current) audioRef.current.defaultPlaybackRate = rate;
    media.playbackRate = rate;
  }
  const playRequest = useRef(0);
  const navigationTarget = useRef<string | undefined>(undefined);
  const playbackCounted = useRef(false);
  const previousUrl = useRef<string | undefined>(undefined);
  const getAudioElement = useCallback(() => audioRef.current, []);
  const { restored, pendingSeek, saveCheckpoint, applyPendingSeek, getResumePosition, getSavedPositionCount, clearPlaybackPositions, resumePositionSaving } = usePlaybackSession({
    ready, savedSession, tracksRef, audioRef, getMedia: getMediaElement, playbackCounted, setQueue, startTrack,
    state: { currentId, queue, volume, muted, playbackRate: rates.music, channelPlaybackRate: rates.channel, shuffle, repeat },
  });
  const { sleepDeadline, sleepSeconds, sleepPausedRef, setSleepTimer } = useSleepTimer(
    getMedia, () => setPlaying(false), notify,
  );
  const { segmentLoop, applySegmentLoop, clearSegmentLoop, repeatSegmentLoop } = useSegmentLoop(
    currentId, playing, getMedia, notify,
  );
  useEffect(() => {
    const media = getMedia();
    if (media) {
      media.volume = volume;
      media.muted = muted;
    }
  }, [volume, muted, youtube]);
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
  function handleEnded() {
    if (sleepPausedRef.current || repeatSegmentLoop()) return;
    next(1, true);
  }
  async function startTrack(id: string, ids?: string[], resume?: ResumeOptions) {
    if (!resume) restored.current = true;
    const track = tracksRef.current.find((t) => t.id === id),
      audio = audioRef.current;
    if (!track || !audio) return;
    navigationTarget.current = id;
    const requestId = ++playRequest.current;
    setLocalFileAccess(undefined);
    sleepPausedRef.current = false;
    if (id !== getMedia()?.dataset.trackId) {
      clearSegmentLoop();
    }
    if (ids) setQueue(ids);
    const active = getMedia();
    if (!resume && id === active?.dataset.trackId && (youtubeRef.current || audio.src)) {
      resumePositionSaving();
      if (active.ended) playbackCounted.current = false;
      try {
        await active.play();
      } catch {
        notify("재생하지 못했습니다. 음악 파일 형식이나 링크를 확인해 주세요.");
      }
      return;
    }
    saveCheckpoint(true);
    const position = resume?.position ?? getResumePosition(track);
    active?.pause();
    pendingSeek.current = null;
    setPlaying(false);
    if (track.source === "youtube") {
      const videoId = youtubeVideoId(track.url || "");
      if (!videoId) {
        navigationTarget.current = active?.dataset.trackId;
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
      media.playbackRate = ratesRef.current[isChannelTrack(track) ? "channel" : "music"];
      if (resume) media.pause();
      if (position) media.currentTime = position;
      youtubeRef.current = media;
      setYoutube({ media, videoId });
      setCurrentId(id);
      setDuration(track.duration);
      playbackCounted.current = resume?.counted ?? false;
      return;
    }
    youtubeRef.current = null;
    setYoutube(undefined);
    let blob: Blob | undefined;
    try {
      blob =
        track.blob ??
        (track.source === "local" ? await storage.blob(id) : undefined);
    } catch (error) {
      if (requestId === playRequest.current) {
        navigationTarget.current = active?.dataset.trackId;
        if (error instanceof LocalFileAccessError)
          setLocalFileAccess({ error, trackId: id, resume });
        else notify(track.localFile && error instanceof Error ? error.message : "음악 파일을 읽지 못했습니다. 다시 시도해 주세요.", track.localFile ? 8000 : undefined);
      }
      return;
    }
    if (
      requestId !== playRequest.current ||
      !tracksRef.current.some((item) => item.id === id)
    )
      return;
    const source = blob ? URL.createObjectURL(blob) : track.url ? normalizeDropboxUrl(track.url) : undefined;
    if (!source) {
      navigationTarget.current = active?.dataset.trackId;
      notify("음악 파일을 찾을 수 없습니다.");
      return;
    }
    if (previousUrl.current?.startsWith("blob:"))
      URL.revokeObjectURL(previousUrl.current);
    previousUrl.current = source;
    setCurrentId(id);

    setDuration(track.duration);
    playbackCounted.current = resume?.counted ?? false;
    audio.dataset.trackId = id;
    const rate = ratesRef.current.music;
    audio.defaultPlaybackRate = rate;
    audio.src = source;
    audio.load();
    if (resume || position > 0) pendingSeek.current = { id, position, longTrackOnly: !resume };
    audio.playbackRate = rate;
    audio.preservesPitch = true;
    if (resume) {
      try { audio.currentTime = position; } catch { /* Retry when metadata arrives. */ }
    }
    applyPendingSeek();
    if (resume) return;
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
  async function grantLocalFileAccess(): Promise<string | undefined> {
    if (!localFileAccess) return;
    const blocked = localFileAccess;
    const requestId = playRequest.current;
    try {
      const permission = await requestLinkedAudioAccess(blocked.error.file);
      if (requestId !== playRequest.current) return;
      if (permission !== "granted")
        return "폴더 접근이 허용되지 않았어요. 다시 허용하거나 브라우저의 사이트 권한 설정을 확인해 주세요.";
      setLocalFileAccess(undefined);
      await startTrack(blocked.trackId, undefined, blocked.resume);
    } catch (error) {
      if (requestId !== playRequest.current) return;
      if (error instanceof DOMException && error.name === "NotFoundError") {
        setLocalFileAccess({ ...blocked, error: new LocalFileAccessError(blocked.error.file, "unavailable") });
        return;
      }
      return "권한을 요청하지 못했어요. 폴더 접근 허용 버튼을 다시 누르거나 브라우저의 사이트 권한 설정을 확인해 주세요.";
    }
  }
  function dismissLocalFileAccess() {
    ++playRequest.current;
    setLocalFileAccess(undefined);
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
    const track = tracksRef.current.find(track => track.id === id);
    if (track && shouldRecord && !shouldRecord(track)) return;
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
    const selectedId = navigationTarget.current ?? getMedia()?.dataset.trackId ?? currentId;
    const availableIds = new Set(tracksRef.current.filter(track => !track.hidden).map((track) => track.id));
    const ids = queue.filter((id) => availableIds.has(id));
    if (!ids.length) return;
    if (ended && repeat === 2 && availableIds.has(selectedId || "")) {
      const media = getMedia();
      if (media) {
        playbackCounted.current = false;
        resumePositionSaving();
        media.currentTime = 0;
        void media.play()
          .catch(() => notify("재생 버튼을 눌러 다시 시작해 주세요."));
      }
      return;
    }
    const index = ids.indexOf(selectedId || "");
    const previousIndex = queue.indexOf(selectedId || "");
    const adjacent = direction > 0
      ? queue.slice(previousIndex + 1).find(id => availableIds.has(id))
      : queue.slice(0, Math.max(0, previousIndex)).reverse().find(id => availableIds.has(id));
    let nextIndex = index >= 0 ? index + direction : adjacent ? ids.indexOf(adjacent) : direction > 0 ? ids.length : -1;
    if (shuffle && direction > 0 && ids.length > 1) {
      const choices = ids.filter((id) => id !== selectedId);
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
    else {
      resumePositionSaving();
      void audio.play().catch((error) => {
        if (!(error instanceof DOMException && error.name === "AbortError"))
          notify("재생을 시작할 수 없습니다. 파일 또는 링크를 확인해 주세요.");
      });
    }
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
  function seekToMarker(time: number) {
    const media = getMedia();
    if (!media || media.dataset.trackId !== currentId || !Number.isFinite(time) ||
      !Number.isFinite(media.duration) || media.duration <= 0 || time < 0 || time > media.duration) return;
    // Marker navigation leaves A–B mode so its monitor cannot undo the jump.
    clearSegmentLoop();
    seekTo(time);
    const markers = trackMarkers(tracksRef.current.find(track => track.id === currentId));
    const index = markers.findIndex(marker => Math.abs(marker.time - time) < 0.001);
    if (index >= 0) notify(markers[index].title?.trim() || `${index + 1}번 마커`, 2000);
  }
  function moveToMarker(direction: -1 | 1) {
    const media = getMedia();
    if (!media || media.dataset.trackId !== currentId) return;
    const track = tracksRef.current.find(track => track.id === currentId);
    const marker = adjacentMarker(trackMarkers(track), media.currentTime, direction);
    if (marker) seekToMarker(marker.time);
  }
  function removeFromQueue(id: string) {
    setQueue((previous) => previous.filter((value) => value !== id));
    if (getMedia()?.dataset.trackId === id) {
      saveCheckpoint(true);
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
      navigationTarget.current = undefined;
      setDuration(0);
    }
  }
  function moveQueuedTrack(id: string, targetId: string, after: boolean) {
    setQueue(previous => {
      if (id === targetId || !previous.includes(id) || !previous.includes(targetId)) return previous;
      const next = previous.filter(value => value !== id);
      next.splice(next.indexOf(targetId) + (after ? 1 : 0), 0, id);
      return next;
    });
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
    const updateRate = () => {
      const rate = media.playbackRate;
      setVideoRate(previous => previous?.media === media && previous.rate === rate ? previous : { media, rate });
      const track = tracksRef.current.find(track => track.id === media.dataset.trackId);
      if (track) rememberPlaybackRate(track, media.requestedPlaybackRate);
    };
    const bindings = {
      play: () => latestEvents.current.onPlay(),
      playing: () => latestEvents.current.onPlaying(),
      pause: () => latestEvents.current.onPause(),
      ended: () => latestEvents.current.onEnded(),
      durationchange: () => latestEvents.current.onDurationChange(),
      error: () => latestEvents.current.onError(),
      ratechange: updateRate,
      timeupdate: () => latestEvents.current.onTimeUpdate(),
    };
    const listeners = Object.entries(bindings).map(([name, listener]) => {
      const guarded = () => { if (youtubeRef.current === media) listener(); };
      media.addEventListener(name, guarded);
      return () => media.removeEventListener(name, guarded);
    });
    if (youtubeRef.current === media) updateRate();
    return () => listeners.forEach((remove) => remove());
  }, [youtube, tracksRef, rememberPlaybackRate]);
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
  useMediaSession({
    track: currentTrack,
    playing,
    getMedia: getMediaElement,
    getTrack: () => tracksRef.current.find(track => track.id === getMedia()?.dataset.trackId),
    play: () => { if (getMedia()?.paused) togglePlayback(); },
    pause: () => getMedia()?.pause(),
    previous: () => {
      if ((getMedia()?.currentTime ?? 0) > 3) seekTo(0);
      else next(-1);
    },
    next: () => next(1),
    seekTo,
  });
  return {
    getSavedPositionCount,
    clearPlaybackPositions,
    localFileAccess,
    grantLocalFileAccess,
    dismissLocalFileAccess,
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
    seekToMarker,
    moveToMarker,
    removeFromQueue,
    moveQueuedTrack,
    duration,
    volume,
    setVolume,
    adjustVolume,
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
