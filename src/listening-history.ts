import type { ListeningHistory, Track } from "./types";
import { getPlayCount } from "./library";
export const RECENT_LIMIT = 50;
const isRecent = (track: ListeningHistory) =>
  Number.isFinite(track.lastPlayedAt) &&
  (track.lastPlayedAt || 0) > (track.recentRemovedAt || 0);
export function getRecentTracks<T extends ListeningHistory>(tracks: T[]): T[] {
  return tracks
    .filter(isRecent)
    .sort(
      (a, b) => b.lastPlayedAt! - a.lastPlayedAt! || b.id.localeCompare(a.id),
    )
    .slice(0, RECENT_LIMIT);
}
export function enforceRecentLimit<T extends ListeningHistory>(tracks: T[]): T[] {
  const keep = new Set(getRecentTracks(tracks).map((track) => track.id));
  return tracks.map((track) =>
    isRecent(track) && !keep.has(track.id)
      ? { ...track, recentRemovedAt: track.lastPlayedAt }
      : track,
  );
}
export function mergePlayCounts(
  a: Pick<Track, "playCount" | "playCountResetAt">,
  b: Pick<Track, "playCount" | "playCountResetAt">,
) {
  const left = a.playCountResetAt || 0,
    right = b.playCountResetAt || 0;
  return {
    playCount:
      left > right
        ? getPlayCount(a)
        : right > left
          ? getPlayCount(b)
          : Math.max(getPlayCount(a), getPlayCount(b)),
    playCountResetAt: Math.max(left, right) || undefined,
  };
}
