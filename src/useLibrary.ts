import { storageErrorMessage } from "./storage-errors";
import { MarkerError } from "./markers";
import { useCallback, useMemo, useRef, useState } from "react";
import type { ListeningHistory, Track, TrackMarker } from "./types";
import type { TrackPatch } from "./track-updates";
import { storage } from "./storage";
import { readEmbeddedLyrics, resolveAudioBlob } from "./audio";
import { LYRICS_VERSION } from "./lyrics";
import { createYouTubeSegments, validateYouTubeSegments } from "./youtube-segments";
import type { YouTubeSegment } from "./youtube-segments";
import { uniqueLinkTracks } from "./link-tracks";
import { mergePlayCounts } from "./listening-history";
import { recordUserEdits } from "./user-track-edits";

export function useLibrary(notify: (message: string) => void) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const tracksRef = useRef(tracks);
  const tracksById = useMemo(
    () => new Map(tracks.map((track) => [track.id, track])),
    [tracks],
  );
  const [historySaving, setHistorySaving] = useState(false);
  const historyWriteBusy = useRef(false);
  const generatingSegments = useRef(false);
  const [lyricsLoadingId, setLyricsLoadingId] = useState<string>();
  const lyricsRequests = useRef(new Set<string>());
  const replaceTracks = useCallback((next: Track[]) => {
    tracksRef.current = next;
    setTracks(next);
  }, []);
  const persistTrack = useCallback(async (operation: Promise<Track | undefined>, allowAdd = false, onError?: (error: unknown) => void) => {
    try {
      const track = await operation;
      if (!track || (!allowAdd && !tracksRef.current.some((item) => item.id === track.id))) return false;
      const next = tracksRef.current.some((t) => t.id === track.id)
        ? tracksRef.current.map((t) => (t.id === track.id ? track : t))
        : [...tracksRef.current, track];
      replaceTracks(next);
      return true;
    } catch (error) {
      onError?.(error);
      notify(storageErrorMessage(error));
      return false;
    }
  }, [replaceTracks, notify]);
  function applyListeningHistory(saved: ListeningHistory[]) {
    const byId = new Map(saved.map((track) => [track.id, track]));
    const next = tracksRef.current.map((track) => {
      const stored = byId.get(track.id);
      return stored
        ? {
          ...track,
          ...mergePlayCounts(track, stored),
          lastPlayedAt:
            Math.max(track.lastPlayedAt || 0, stored.lastPlayedAt || 0) ||
            undefined,
          recentRemovedAt: stored.recentRemovedAt,
        }
        : track;
    });
    replaceTracks(next);

  }
  async function manageListeningHistory(
    action: "remove" | "reset",
    ids: string[],
  ) {
    if (historyWriteBusy.current || !ids.length) return false;
    historyWriteBusy.current = true;
    setHistorySaving(true);
    try {
      const saved =
        action === "remove"
          ? await storage.removeRecent(ids)
          : await storage.resetPlayCounts(ids);
      applyListeningHistory(saved);
      notify(
        action === "remove"
          ? "선택한 곡을 최근 재생에서 제거했어요. 음악은 라이브러리에 유지됩니다."
          : "재생횟수를 0으로 초기화했어요. 최근 재생 기록은 유지됩니다.",
      );
      return true;
    } catch {
      notify("변경 사항을 저장하지 못했어요. 다시 시도해 주세요.");
      return false;
    } finally {
      historyWriteBusy.current = false;
      setHistorySaving(false);
    }
  }
  async function loadTrackLyrics(track: Track) {
    if (track.source === "youtube") return;
    if (lyricsRequests.current.has(track.id)) return;
    lyricsRequests.current.add(track.id);
    setLyricsLoadingId(track.id);
    try {
      const blob = await resolveAudioBlob(track);
      if (!blob) throw new Error("음악 파일을 찾을 수 없습니다.");
      const lyrics = await readEmbeddedLyrics(blob);
      const latest = tracksRef.current.find((item) => item.id === track.id);
      if (latest)
        await persistTrack(
          storage.patchTrack(latest.id, {
            lyrics,
            lyricsVersion: LYRICS_VERSION,
            lyricsStatus: lyrics ? "found" : "none",
          }),
        );
    } catch {
      const latest = tracksRef.current.find((item) => item.id === track.id);
      if (latest)
        await persistTrack(
          storage.patchTrack(latest.id, {
            lyricsStatus: "unavailable",
            lyricsVersion: LYRICS_VERSION,
          }),
        );
    } finally {
      lyricsRequests.current.delete(track.id);
      setLyricsLoadingId((id) => (id === track.id ? undefined : id));
    }
  }
  async function updateTags(ids: string[], tags: string[], action: "add" | "remove") {
    const saved = await storage.updateTags(ids, tags, action);
    const byId = new Map(saved.map((track) => [track.id, track.tags]));
    let count = 0;
    const next = tracksRef.current.map((track) => {
      if (!byId.has(track.id)) return track;
      count++;
      return { ...track, tags: byId.get(track.id) };
    });
    if (count) replaceTracks(next);
    return count;
  }
  async function deleteTrack(id: string) {
    await storage.deleteTrack(id);
    replaceTracks(tracksRef.current.filter((track) => track.id !== id));
  }
  async function deleteTracks(ids: string[]) {
    const removed = new Set(ids);
    await storage.deleteTracks([...removed]);
    replaceTracks(tracksRef.current.filter(track => !removed.has(track.id)));
  }
  async function saveYouTubeSegmentPlan(source: Track, segments: YouTubeSegment[]) {
    try {
      const latest = tracksRef.current.find(track => track.id === source.id);
      if (!latest) throw new Error("원본 영상이 라이브러리에 없습니다.");
      const plan = validateYouTubeSegments(latest, segments, true);
      return await persistTrack(storage.patchTrack(latest.id, { youtubeSegments: plan }));
    } catch (error) {
      notify(error instanceof Error ? error.message : "구간 정보를 저장하지 못했습니다.");
      return false;
    }
  }
  async function addYouTubeSegments(source: Track) {
    if (generatingSegments.current) return false;
    generatingSegments.current = true;
    try {
      const latest = tracksRef.current.find(track => track.id === source.id);
      if (!latest) throw new Error("원본 영상이 라이브러리에 없습니다.");
      const tracks = createYouTubeSegments(latest, latest.youtubeSegments ?? []);
      const candidates = uniqueLinkTracks(tracks, tracksRef.current);
      const saved = candidates.length ? await storage.addTracks(candidates) : [];
      replaceTracks([...tracksRef.current, ...saved]);
      notify(`${saved.length}곡을 생성했어요.${tracks.length > saved.length ? ` 이미 생성된 ${tracks.length - saved.length}개 구간은 건너뛰었어요.` : ""}`);
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "곡을 생성하지 못했습니다.");
      return false;
    } finally { generatingSegments.current = false; }
  }
  async function setTracksHidden(ids: string[], hidden: boolean) {
    try {
      const saved = await storage.setTracksHidden(ids, hidden);
      const changed = new Set(saved.map(track => track.id));
      replaceTracks(tracksRef.current.map(track => changed.has(track.id) ? { ...track, hidden } : track));
      notify(hidden ? `${saved.length}곡을 숨겼어요. ‘숨긴 음악’에서 다시 표시할 수 있어요.` : `${saved.length}곡을 다시 표시했어요.`);
      return true;
    } catch { notify("표시 상태를 저장하지 못했어요. 다시 시도해 주세요."); return false; }
  }
  async function persistMarkers(operation: Promise<Track | undefined>) {
    try {
      const saved = await operation;
      if (!saved) { notify("곡이 라이브러리에 없습니다."); return false; }
      return await persistTrack(Promise.resolve(saved));
    } catch (error) {
      notify(error instanceof MarkerError ? error.message : "마커를 저장하지 못했어요. 다시 시도해 주세요.");
      return false;
    }
  }
  function updateDuration(id: string, duration: number) {
    const track = tracksRef.current.find((item) => item.id === id);
    if (track && Math.abs(track.duration - duration) > 0.5)
      void persistTrack(storage.patchTrack(id, { duration }));
  }
  return {
    tracks,
    tracksRef,
    tracksById,
    replaceTracks,
    persistTrack,
    addTrack: (track: Track) => persistTrack(storage.addTrack(track), true),
    patchTrack: (id: string, patch: TrackPatch) => {
      const track = tracksRef.current.find(track => track.id === id);
      return persistTrack(storage.patchTrack(id, {...patch, ...(track ? {userEdits: recordUserEdits(track, patch)} : {})}));
    },
    toggleFavorite: async (track: Track) => { await persistTrack(storage.toggleFavorite(track.id)); },
    updateTags,
    deleteTrack,
    deleteTracks,
    updateDuration,
    saveMarkers: (id: string, markers: TrackMarker[]) => persistMarkers(storage.saveMarkers(id, markers)),
    renameMarker: (id: string, markerId: string, title: string) => persistMarkers(storage.renameMarker(id, markerId, title)),
    deleteMarker: (id: string, markerId: string) => persistMarkers(storage.deleteMarker(id, markerId)),
    addMarker: (id: string, time: number) => persistMarkers(storage.addMarker(id, time)),
    addYouTubeSegments,
    saveYouTubeSegmentPlan,
    setTracksHidden,
    historySaving,
    applyListeningHistory,
    manageListeningHistory,
    lyricsLoadingId,
    lyricsRequests,
    loadTrackLyrics,
  };
}
export type Library = ReturnType<typeof useLibrary>;
