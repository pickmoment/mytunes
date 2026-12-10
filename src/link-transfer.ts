import { validateMarkers } from "./markers";
import type { Track } from "./types";
import { captureTrackInfo } from "./track-info";
import { validateYouTubeSegments } from "./youtube-segments";
import type { TrackMarker, YouTubeSegment } from "./types";
import { normalizeTags } from "./tags";
import { isYouTubeHost, youtubeVideoId } from "./youtube";
import { normalizeDropboxUrl } from "./dropbox";

import { isLinkTrack } from "./link-tracks";
export { isLinkTrack, linkIdentity } from "./link-tracks";

export function exportLinkTracks(tracks: Track[]): string {
  return JSON.stringify({
    format: "mytunes-links", version: 1, exportedAt: new Date().toISOString(),
    tracks: tracks.filter(isLinkTrack).map((track) => ({
      source: track.source, url: track.url, title: track.title, artist: track.artist,
      album: track.album, genre: track.genre, tags: track.tags, year: track.year,
      bpm: track.bpm, duration: track.duration, artwork: track.artwork,
      favorite: track.favorite, markers: track.markers, youtubeStart: track.youtubeStart, youtubeEnd: track.youtubeEnd, youtubeSegments: track.youtubeSegments,
    })),
  }, null, 2);
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown, fallback = "", limit = 300) => typeof value === "string" ? value.trim().slice(0, limit) : fallback;
function artwork(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  if (/^data:image\/(jpeg|png|webp|gif);base64,[\da-z+/=]+$/i.test(value) && value.length < 4_000_000) return value;
  try { const url = new URL(value); if (url.protocol === "https:" || url.protocol === "http:") return url.href; } catch { /* Omit unsupported images. */ }
}
export function importLinkTracks(input: string): Track[] {
  let bundle: unknown;
  try { bundle = JSON.parse(input); } catch { throw new Error("올바른 JSON 링크 목록 파일을 선택해 주세요."); }
  if (!record(bundle) || bundle.format !== "mytunes-links" || bundle.version !== 1 || !Array.isArray(bundle.tracks) || !bundle.tracks.length || bundle.tracks.length > 10000)
    throw new Error("mytunes에서 내보낸 링크 목록 파일이 필요합니다(1~10,000곡).");
  const addedAt = Date.now();
  return bundle.tracks.map((entry: unknown, index: number): Track => {
    if (!record(entry) || (entry.source !== "youtube" && entry.source !== "url") || typeof entry.url !== "string")
      throw new Error(`${index + 1}번 음악의 링크 정보가 올바르지 않습니다.`);
    let url: URL;
    try { url = new URL(entry.url); if (!["http:", "https:"].includes(url.protocol)) throw new Error(); }
    catch { throw new Error(`${index + 1}번 음악의 주소가 올바르지 않습니다.`); }
    const videoId = youtubeVideoId(url.href);
    if ((entry.source === "youtube" || isYouTubeHost(url.hostname)) && !videoId)
      throw new Error(`${index + 1}번 음악의 YouTube 영상 주소를 확인해 주세요.`);
    const source = videoId ? "youtube" : "url";
    const hasSegment = entry.youtubeStart !== undefined || entry.youtubeEnd !== undefined;
    const start = entry.youtubeStart, end = entry.youtubeEnd;
    if (hasSegment && (source !== "youtube" || typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 0.25))
      throw new Error(`${index + 1}번 음악의 구간 시간이 올바르지 않습니다.`);
    const bpm = typeof entry.bpm === "number" && Number.isFinite(entry.bpm) && entry.bpm >= 1 && entry.bpm <= 999 ? entry.bpm : undefined;
    const track: Track = {
      id: crypto.randomUUID(), source,
      url: videoId ? `https://www.youtube.com/watch?v=${videoId}` : normalizeDropboxUrl(url.href),
      title: text(entry.title, "링크 음악") || "링크 음악", artist: text(entry.artist, source === "youtube" ? "YouTube" : "알 수 없는 아티스트"),
      album: text(entry.album), genre: text(entry.genre, "", 100),
      tags: Array.isArray(entry.tags) ? normalizeTags(entry.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 100).map(tag => tag.slice(0, 100))) : undefined,
      year: typeof entry.year === "number" && Number.isInteger(entry.year) && entry.year >= 1000 && entry.year <= 2999 ? entry.year : undefined,
      bpm, bpmSource: bpm ? "manual" : undefined,
      duration: hasSegment ? (end as number) - (start as number) : typeof entry.duration === "number" && Number.isFinite(entry.duration) && entry.duration >= 0 ? entry.duration : 0,
      youtubeStart: hasSegment ? start as number : undefined, youtubeEnd: hasSegment ? end as number : undefined,
      artwork: artwork(entry.artwork), format: source === "youtube" ? "YouTube" : "LINK", size: 0,
      favorite: entry.favorite === true, addedAt: addedAt - index, analysis: "unavailable",
      lyricsStatus: source === "youtube" ? "none" : undefined,
      note: source === "youtube" ? "YouTube 링크 목록에서 가져온 영상입니다. 파형·자동 BPM 분석·내장 가사는 지원하지 않습니다." : "링크 목록에서 가져온 음악입니다.",
    };
    if (entry.markers !== undefined) {
      if (!Array.isArray(entry.markers) || entry.markers.some(marker => !record(marker) || typeof marker.id !== "string" || (marker.title !== undefined && typeof marker.title !== "string") || typeof marker.time !== "number"))
        throw new Error(`${index + 1}번 음악의 마커 정보가 올바르지 않습니다.`);
      track.markers = validateMarkers(track, entry.markers as TrackMarker[]);
    }
    if (entry.youtubeSegments !== undefined) {
      if (!Array.isArray(entry.youtubeSegments) || entry.youtubeSegments.some(part => !record(part) || typeof part.title !== "string" || typeof part.start !== "number" || typeof part.end !== "number"))
        throw new Error(`${index + 1}번 음악의 구간 정보가 올바르지 않습니다.`);
      track.youtubeSegments = validateYouTubeSegments(track, entry.youtubeSegments as YouTubeSegment[], true);
    }
    return { ...track, initialInfo: captureTrackInfo(track) };
  });
}
