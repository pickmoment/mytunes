import { useCallback, useEffect, useRef } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { Track } from "./types";
import { writePlaybackSession } from "./playback-session";
import type { PlaybackSession } from "./playback-session";
import type { PlaybackMedia } from "./youtube-media";
import { readTrackProgress, RESUME_MIN_DURATION, writeTrackProgress } from "./track-progress";

export type ResumeOptions = { position: number; counted: boolean };
type SessionState = Pick<PlaybackSession, "currentId" | "queue" | "volume" | "muted" | "playbackRate" | "shuffle" | "repeat">;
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
  const progress = useRef<Map<string, number> | null>(null);
  if (!progress.current) progress.current = readTrackProgress();
  const pendingSeek = useRef<{ id: string; position: number; longTrackOnly?: boolean } | null>(null);
  const sessionState = useRef(state);
  sessionState.current = state;
  const latest = useRef({ getMedia, startTrack });
  latest.current = { getMedia, startTrack };
  const saveCheckpoint = useCallback((force = false, override?: PlaybackMedia | null) => {
    if (!restored.current) return;
    const now = Date.now();
    if (!force && now - lastSaved.current < 1000) return;
    const state = sessionState.current;
    const media = override ?? latest.current.getMedia();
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
    if (matching && !pendingSeek.current && media.readyState >= 1) {
      const positions = progress.current!;
      const track = tracksRef.current.find(track => track.id === state.currentId);
      const duration = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : track?.duration ?? 0;
      if (duration > 0) {
        if (duration >= RESUME_MIN_DURATION && !media.ended && snapshot.position > 0 && snapshot.position < duration)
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
  }, [tracksRef]);
  function getResumePosition(track: Track) {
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
  }, [state.currentId, state.queue, state.volume, state.muted, state.playbackRate, state.shuffle, state.repeat, getMedia, saveCheckpoint]);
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
  return { restored, pendingSeek, saveCheckpoint, applyPendingSeek, getResumePosition };
}
