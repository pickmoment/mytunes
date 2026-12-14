import type { Filters, Sort, SortDirection, Track } from "./types";
import { tagKey } from "./tags";
export const emptyFilters: Filters = {
  query: "",
  genre: "",
  source: "",
  minBpm: "",
  maxBpm: "",
  unknownBpm: false,
  tags: [],
};
export function defaultSortDirection(sort: Sort): SortDirection {
  return sort === "added" || sort === "plays" || sort === "played" ? "desc" : "asc";
}
export function filterTracks(
  tracks: Track[],
  filters: Filters,
  sort: Sort,
  direction: SortDirection = defaultSortDirection(sort),
): Track[] {
  const words = filters.query
    .trim()
    .normalize("NFC")
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return tracks
    .filter((t) => {
      if (words.length) {
        const markerTitles = (t.markers ?? []).map(marker => marker.title ?? "").join(" ");
        const text = `${t.title} ${t.artist} ${t.album} ${t.genre} ${(t.tags ?? []).map((tag) => "#" + tag).join(" ")} ${t.year ?? ""} ${t.format} ${t.bpm ?? ""} ${markerTitles}`
          .normalize("NFC")
          .toLocaleLowerCase();
        if (!words.every((word) => text.includes(word))) return false;
      }
      return (
        (!filters.genre || t.genre === filters.genre) &&
        (!filters.source || t.source === filters.source) &&
        (!filters.unknownBpm || !t.bpm) &&
        filters.tags.every((tag) =>
          (t.tags ?? []).some((value) => tagKey(value) === tagKey(tag)),
        ) &&
        (!filters.minBpm ||
          (t.bpm !== undefined && t.bpm >= Number(filters.minBpm))) &&
        (!filters.maxBpm ||
          (t.bpm !== undefined && t.bpm <= Number(filters.maxBpm)))
      );
    })
    .sort((a, b) => {
      // Keep unknown values after known values in either direction.
      if (sort === "bpm" && (a.bpm === undefined || b.bpm === undefined)) {
        return Number(a.bpm === undefined) - Number(b.bpm === undefined);
      }
      if (sort === "played" && (!a.lastPlayedAt || !b.lastPlayedAt)) {
        const missing = Number(!a.lastPlayedAt) - Number(!b.lastPlayedAt);
        if (missing) return missing;
      }
      const comparison = sort === "title" || sort === "artist"
        ? a[sort].localeCompare(b[sort], "ko")
        : sort === "bpm"
          ? a.bpm! - b.bpm!
          : sort === "plays"
            ? getPlayCount(a) - getPlayCount(b)
            : sort === "played"
              ? (a.lastPlayedAt || 0) - (b.lastPlayedAt || 0)
              : sort === "duration"
                ? a.duration - b.duration
                : a.addedAt - b.addedAt;
      return comparison * (direction === "asc" ? 1 : -1) ||
        (sort === "plays" || sort === "played" ? b.addedAt - a.addedAt : 0);
    });
}
export function getPlayCount(track: Pick<Track, "playCount">): number {
  return Number.isSafeInteger(track.playCount) && track.playCount! >= 0
    ? track.playCount!
    : 0;
}
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export function totalTime(tracks: Track[]): string {
  const minutes = Math.floor(tracks.reduce((s, t) => s + t.duration, 0) / 60);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`
    : `${minutes}분`;
}
export function isAudioFile(file: File): boolean {
  return (
    file.type.startsWith("audio/") ||
    /\.(mp3|m4a|mp4|flac|wav|ogg|oga|opus|aac|aif|aiff|webm)$/i.test(file.name)
  );
}
