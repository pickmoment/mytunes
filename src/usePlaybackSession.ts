import { useCallback, useEffect, useRef } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { Track } from "./types";
import { PLAYBACK_SESSION_KEY, writePlaybackSession } from "./playback-session";
import type { PlaybackSession } from "./playback-session";
import type { PlaybackMedia } from "./youtube-media";
import { readTrackProgress, RESUME_MIN_DURATION, TRACK_PROGRESS_KEY, writeTrackProgress } from "./track-progress";

export type ResumeOptions = { position: number; counted: boolean };
type SessionState = Pick<PlaybackSession, "currentId" | "queue" | "volume" | "muted" | "playbackRate" | "channelPlaybackRate" | "shuffle" | "repeat">;
interface PlaybackSessionOptions {
  ready: boolean;
  savedSession: PlaybackSession | undefined;
  state: SessionState;
  tracksRef: RefObject<Track[]>;
  audioRef: RefObject<HTMLAudioElement | null>;
  getMedia: () => PlaybackMedia | null;
  playbackCounted: RefObject<boolean>;
  setQueue: Dispatch<SetStateAction<string[]>>;
  startTrack: (id: string, ids?: string[], resume?: ResumeOptions) => Promise<void>;
}

export function usePlaybackSession({
  ready, savedSession, state, tracksRef, audioRef, getMedia, playbackCounted, setQueue, startTrack,
}: PlaybackSessionOptions) {
  const restored = useRef(false);
  const lastSaved = useRef(0);
  const lastCheckpoint = useRef(savedSession);
  const positionClearedFor = useRef<string | undefined>(undefined);
  const progress = useRef<Map<string, number> | null>(null);
  if (!progress.current) progress.current = readTrackProgress();
  const pendingSeek = useRef<{ id: string; position: number; longTrackOnly?: boolean } | null>(null);
  const sessionState = useRef(state);
  sessionState.current = state;
  const latest = useRef({ getMedia, startTrack });
  latest.current = { getMedia, startTrack };
  const getSavedPositionCount = useCallback(() => {
    const ids = new Set(progress.current!.keys());
    const checkpoint = lastCheckpoint.current;
    if (checkpoint?.currentId && checkpoint.position > 0) ids.add(checkpoint.currentId);
    return ids.size;
  }, []);
  const clearPlaybackPositions = useCallback(() => {
    if (!restored.current) throw new Error("음악 목록을 불러온 뒤 재생 위치를 정리해 주세요.");
    const count = getSavedPositionCount();
    const state = sessionState.current;
    const snapshot: PlaybackSession = {
      version: 1, ...state, position: 0,
      counted: !!state.currentId && playbackCounted.current, ended: false,
    };
    const previousSession = localStorage.getItem(PLAYBACK_SESSION_KEY);
    try {
      localStorage.setItem(PLAYBACK_SESSION_KEY, JSON.stringify(snapshot));
      localStorage.removeItem(TRACK_PROGRESS_KEY);
    } catch (error) {
      try {
        if (previousSession === null) localStorage.removeItem(PLAYBACK_SESSION_KEY);
        else localStorage.setItem(PLAYBACK_SESSION_KEY, previousSession);
      } catch { /* Surface the original failure without claiming success. */ }
      throw error;
    }
    progress.current!.clear();
    lastCheckpoint.current = snapshot;
    // Keep the current media clock intact, but do not immediately recreate
    // the cleared position from timeupdate, pause or page-exit events.
    positionClearedFor.current = state.currentId;
    return count;
  }, [getSavedPositionCount, playbackCounted]);
  function resumePositionSaving() { positionClearedFor.current = undefined; }
  const saveCheckpoint = useCallback((force = false, override?: PlaybackMedia | null) => {
    if (!restored.current) return;
    const now = Date.now();
    if (!force && now - lastSaved.current < 1000) return;
    const state = sessionState.current;
    const media = override ?? latest.current.getMedia();
    const matching = !!state.currentId && media?.dataset.trackId === state.currentId;
    // Native audio resets its clock while unloaded. YouTube keeps a virtual
    // clock (including pending seeks), so it remains usable before attachment.
    const readable = matching && (media !== audioRef.current || media.readyState >= 1);
    const waiting = pendingSeek.current && pendingSeek.current.id === state.currentId ? pendingSeek.current.position : undefined;
    const previous = lastCheckpoint.current && lastCheckpoint.current.currentId === state.currentId ? lastCheckpoint.current.position : 0;
    const position = state.currentId ? waiting ?? (readable ? media.currentTime : previous) : 0;
    const cleared = !!state.currentId && positionClearedFor.current === state.currentId;
    const snapshot = {
      version: 1 as const, ...state,
      position: !cleared && Number.isFinite(position) ? Math.max(0, position) : 0,
      counted: !!state.currentId && playbackCounted.current,
      ended: matching && media.ended,
    };
    if (matching && !pendingSeek.current && media.readyState >= 1) {
      const positions = progress.current!;
      const track = tracksRef.current.find(track => track.id === state.currentId);
      const duration = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : track?.duration ?? 0;
      if (duration > 0) {
        if (!cleared && duration >= RESUME_MIN_DURATION && !media.ended && snapshot.position > 0 && snapshot.position < duration)
          positions.set(state.currentId!, snapshot.position);
        else positions.delete(state.currentId!);
        const known = new Set(tracksRef.current.map(track => track.id));
        for (const id of positions.keys()) if (!known.has(id)) positions.delete(id);
        writeTrackProgress(positions);
      }
    }
    lastSaved.current = now;
    lastCheckpoint.current = snapshot;
    writePlaybackSession(snapshot);
  }, [tracksRef, audioRef]);
  function getResumePosition(track: Track) {
    if (positionClearedFor.current === track.id) resumePositionSaving();
    if (track.duration > 0 && track.duration < RESUME_MIN_DURATION) return 0;
    const position = progress.current!.get(track.id) ?? 0;
    return track.duration > 0 && position >= track.duration ? 0 : position;
  }
  const applyPendingSeek = () => {
    const pending = pendingSeek.current, audio = audioRef.current;
    if (!pending || !audio || audio.dataset.trackId !== pending.id || audio.readyState < 1 || !Number.isFinite(audio.duration)) return;
    try {
      audio.currentTime = pending.longTrackOnly && audio.duration < RESUME_MIN_DURATION
        ? 0 : Math.min(pending.position, Math.max(0, audio.duration - 0.05));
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
    void latest.current.startTrack(track.id, ids, { position, counted: !saved!.ended && saved!.counted }).then(() => {
      if (active) restored.current = true;
    });
    return () => { active = false; };
  }, [ready, savedSession, tracksRef, setQueue]);
  useEffect(() => {
    saveCheckpoint(true);
  }, [state.currentId, state.queue, state.volume, state.muted, state.playbackRate, state.channelPlaybackRate, state.shuffle, state.repeat, getMedia, saveCheckpoint]);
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
  return { restored, pendingSeek, saveCheckpoint, applyPendingSeek, getResumePosition, getSavedPositionCount, clearPlaybackPositions, resumePositionSaving };
}
