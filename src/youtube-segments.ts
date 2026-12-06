import type { Track } from "./types";
import { captureTrackInfo } from "./track-info";
import { youtubeVideoId } from "./youtube";

export type YouTubeSegment = { title: string; start: number; end: number };
export function parseVideoTime(value: string): number | undefined {
  const text = value.trim();
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(text)) return;
  const parts = text.split(":").map(Number);
  if (parts.length > 1 && parts.slice(1).some((part) => part >= 60)) return;
  const seconds = parts.reduce((total, part) => total * 60 + part, 0);
  return Number.isFinite(seconds) ? seconds : undefined;
}
export function createYouTubeSegments(source: Track, segments: YouTubeSegment[]): Track[] {
  if (source.source !== "youtube" || !youtubeVideoId(source.url || "") || source.youtubeStart !== undefined)
    throw new Error("전체 YouTube 영상에서 구간을 나눠 주세요.");
  if (!segments.length || segments.length > 100) throw new Error("1~100개의 구간을 입력해 주세요.");
  let previousEnd = 0;
  const addedAt = Date.now();
  return segments.map((segment, index) => {
    if (!segment.title.trim() || segment.title.trim().length > 300)
      throw new Error(`${index + 1}번 구간의 제목을 1~300자로 입력해 주세요.`);
    if (!Number.isFinite(segment.start) || !Number.isFinite(segment.end) || segment.start < previousEnd || segment.end - segment.start < 0.25 || (source.duration > 0 && segment.end > source.duration))
      throw new Error(`${index + 1}번 구간의 시간을 확인해 주세요. 구간은 겹치지 않고, 길이가 0.25초 이상이어야 합니다.`);
    previousEnd = segment.end;
    const track: Track = {
      id: crypto.randomUUID(),
      title: segment.title.trim(),
      artist: source.artist,
      album: source.album,
      genre: source.genre,
      tags: source.tags ? [...source.tags] : undefined,
      year: source.year,
      artwork: source.artwork,
      source: "youtube",
      url: source.url,
      youtubeStart: segment.start,
      youtubeEnd: segment.end,
      duration: segment.end - segment.start,
      format: "YouTube",
      size: 0,
      favorite: false,
      addedAt: addedAt - index,
      analysis: "unavailable",
      lyricsStatus: source.lyricsStatus,
      lyricsVersion: source.lyricsVersion,
      note: "YouTube 영상의 지정한 구간만 재생합니다. 파형·자동 BPM 분석·내장 가사는 지원하지 않습니다.",
    };
    return { ...track, initialInfo: captureTrackInfo(track) };
  });
}
