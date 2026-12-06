import { useCallback, useMemo, useRef, useState } from "react";
import type { ListeningHistory, Track } from "./types";
import type { TrackPatch } from "./track-updates";
import { storage } from "./storage";
import { readEmbeddedLyrics, resolveAudioBlob } from "./audio";
import { LYRICS_VERSION } from "./lyrics";
import { createYouTubeSegments } from "./youtube-segments";
import type { YouTubeSegment } from "./youtube-segments";
import { youtubeVideoId } from "./youtube";
import { mergePlayCounts } from "./listening-history";

export function useLibrary(notify: (message: string) => void) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const tracksRef = useRef(tracks);
  const tracksById = useMemo(
    () => new Map(tracks.map((track) => [track.id, track])),
    [tracks],
  );
  const [historySaving, setHistorySaving] = useState(false);
  const historyWriteBusy = useRef(false);
  const [lyricsLoadingId, setLyricsLoadingId] = useState<string>();
  const lyricsRequests = useRef(new Set<string>());
  const replaceTracks = useCallback((next: Track[]) => {
    tracksRef.current = next;
    setTracks(next);
  }, []);
  const persistTrack = useCallback(async (operation: Promise<Track | undefined>, allowAdd = false) => {
    try {
      const track = await operation;
      if (!track || (!allowAdd && !tracksRef.current.some((item) => item.id === track.id))) return false;
      const next = tracksRef.current.some((t) => t.id === track.id)
        ? tracksRef.current.map((t) => (t.id === track.id ? track : t))
        : [...tracksRef.current, track];
      replaceTracks(next);
      return true;
    } catch {
      notify(
        "저장하지 못했습니다. 브라우저 저장 공간이 부족하거나 저장소 접근이 차단되었습니다.",
      );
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
  async function addYouTubeSegments(source: Track, segments: YouTubeSegment[]) {
    try {
      if (!tracksRef.current.some((track) => track.id === source.id)) throw new Error("원본 영상이 라이브러리에 없습니다.");
      const tracks = createYouTubeSegments(source, segments);
      const id = youtubeVideoId(source.url || "");
      if (tracks.some((candidate) => tracksRef.current.some((track) => track.source === "youtube" && youtubeVideoId(track.url || "") === id && track.youtubeStart === candidate.youtubeStart && track.youtubeEnd === candidate.youtubeEnd)))
        throw new Error("이미 추가한 구간이 있습니다. 해당 구간을 제외한 뒤 다시 저장해 주세요.");
      const saved = await storage.addTracks(tracks);
      replaceTracks([...tracksRef.current, ...saved]);
      notify(`${saved.length}개 구간을 별도 곡으로 저장했어요.`);
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "구간을 저장하지 못했습니다.");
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
    patchTrack: (id: string, patch: TrackPatch) => persistTrack(storage.patchTrack(id, patch)),
    toggleFavorite: async (track: Track) => { await persistTrack(storage.toggleFavorite(track.id)); },
    updateTags,
    deleteTrack,
    updateDuration,
    addYouTubeSegments,
    historySaving,
    applyListeningHistory,
    manageListeningHistory,
    lyricsLoadingId,
    lyricsRequests,
    loadTrackLyrics,
  };
}
export type Library = ReturnType<typeof useLibrary>;
