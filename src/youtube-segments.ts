import type { Track, YouTubeSegment } from "./types";
import { captureTrackInfo } from "./track-info";
import { youtubeVideoId } from "./youtube";

export type { YouTubeSegment } from "./types";
export const MAX_YOUTUBE_SEGMENTS = 100;

export function parseVideoTime(value: string): number | undefined {
  const text = value.trim();
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(text)) return;
  const parts = text.split(":").map(Number);
  if (parts.length > 1 && parts.slice(1).some((part) => part >= 60)) return;
  const seconds = parts.reduce((total, part) => total * 60 + part, 0);
  return Number.isFinite(seconds) ? seconds : undefined;
}

export function parseYouTubeSegmentText(text: string): Pick<YouTubeSegment, "title" | "start">[] {
  // Bracketed timestamps can appear anywhere. Bare timestamps begin a line or follow a wide gap.
  const timestamps = /\[[ \t]*(\d+(?::\d+){1,2}(?:\.\d+)?)[ \t]*\](?:\([^\s)]+\))?|(?:^[ \t]*(?:[-*•][ \t]+)?|(?<![ \t])[ \t]{2,})(\d+(?::\d+){1,2}(?:\.\d+)?)(?=[ \t]+|$)/gm;
  const matches = [...text.matchAll(timestamps)];
  if (!matches.length) throw new Error("텍스트에서 분:초 또는 시:분:초 형식의 시작 시간을 찾지 못했어요.");
  if (matches.length > MAX_YOUTUBE_SEGMENTS) throw new Error(`한 번에 ${MAX_YOUTUBE_SEGMENTS}개까지 구간을 가져올 수 있어요.`);

  let previousStart = -1;
  return matches.map((match, index) => {
    const start = parseVideoTime(match[1] ?? match[2]);
    if (start === undefined || start <= previousStart)
      throw new Error(`${index + 1}번 구간의 시작 시간을 확인해 주세요. 시작 시간은 앞 구간보다 늦어야 해요.`);
    previousStart = start;

    const title = text.slice(match.index + match[0].length, matches[index + 1]?.index).trim()
      .split(/\r\n?|\n/, 1)[0]
      // YouTube comments can add an inline category heading followed by a custom emoji.
      .replace(/(?<![ \t])[ \t]{2,}[^()[\]\r\n]+\[[^\]\r\n]+\]\(https?:\/\/[^\s)]*\/s\/gaming\/emoji\/[^\s)]*\)$/, "")
      .replace(/\[([^\]\r\n]+)\]\([^\s)]+\)/g, "$1")
      .replace(/^[-–—|][ \t]+/, "")
      .trim();
    if (!title || title.length > 300) throw new Error(`${index + 1}번 구간의 제목을 1~300자로 입력해 주세요.`);
    return { title, start };
  });
}

export function validateYouTubeSegments(source: Track, segments: YouTubeSegment[], allowEmpty = false): YouTubeSegment[] {
  if (source.source !== "youtube" || !youtubeVideoId(source.url || "") || source.youtubeStart !== undefined)
    throw new Error("전체 YouTube 영상에서 구간을 나눠 주세요.");
  if ((!allowEmpty && !segments.length) || segments.length > MAX_YOUTUBE_SEGMENTS) throw new Error(`1~${MAX_YOUTUBE_SEGMENTS}개의 구간을 입력해 주세요.`);
  let previousEnd = 0;
  return segments.map((segment, index) => {
    if (typeof segment.title !== "string" || !segment.title.trim() || segment.title.trim().length > 300)
      throw new Error(`${index + 1}번 구간의 제목을 1~300자로 입력해 주세요.`);
    if (!Number.isFinite(segment.start) || !Number.isFinite(segment.end) || segment.start < previousEnd || segment.end - segment.start < 0.25 || (source.duration > 0 && segment.end > source.duration))
      throw new Error(`${index + 1}번 구간의 시간을 확인해 주세요. 구간은 겹치지 않고, 길이가 0.25초 이상이어야 합니다.`);
    previousEnd = segment.end;
    return { title: segment.title.trim(), start: segment.start, end: segment.end };
  });
}
export function createYouTubeSegments(source: Track, segments: YouTubeSegment[]): Track[] {
  const addedAt = Date.now();
  return validateYouTubeSegments(source, segments).map((segment, index) => {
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
      markers: source.markers?.filter(marker => marker.time >= segment.start && marker.time <= segment.end)
        .map(marker => ({ ...marker, time: marker.time - segment.start })),
      format: "YouTube",
      size: 0,
      favorite: false,
      addedAt: addedAt - index,
      analysis: "unavailable",
      lyricsStatus: source.lyricsStatus,
      lyricsVersion: source.lyricsVersion,
      note: "YouTube 영상의 지정한 구간만 재생합니다. 파형·자동 BPM 분석·내장 가사는 지원하지 않습니다.",
    };
    return { ...track, initialInfo: captureTrackInfo(track), userEdits: {...source.userEdits, title: track.title} };
  });
}

// Older versions saved generated tracks without keeping the source's segment plan.
export function restoreYouTubeSegmentPlans(tracks: Track[]): Track[] {
  const byVideo = new Map<string, YouTubeSegment[]>();
  for (const track of tracks) {
    if (track.source !== "youtube" || track.youtubeStart === undefined || track.youtubeEnd === undefined) continue;
    const id = youtubeVideoId(track.url || "");
    if (!id) continue;
    const segments = byVideo.get(id) ?? [];
    if (!segments.some(part => part.start === track.youtubeStart && part.end === track.youtubeEnd)) segments.push({ title: track.title, start: track.youtubeStart, end: track.youtubeEnd });
    byVideo.set(id, segments);
  }
  return tracks.map(track => {
    if (track.source !== "youtube" || track.youtubeStart !== undefined || track.youtubeSegments !== undefined) return track;
    const segments = byVideo.get(youtubeVideoId(track.url || "") || "");
    if (!segments?.length) return track;
    try { return { ...track, youtubeSegments: validateYouTubeSegments(track, [...segments].sort((a, b) => a.start - b.start)) }; }
    catch { return track; }
  });
}
