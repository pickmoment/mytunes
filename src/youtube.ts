import type { Track } from "./types";
import { LYRICS_VERSION } from "./lyrics";
import { captureTrackInfo } from "./track-info";

const VIDEO_ID = /^[\w-]{11}$/;
export function isYouTubeHost(host: string) {
  return /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(host);
}

// Only accept known video routes; playlists, channels and lookalike hosts are not videos.
export function youtubeVideoId(input: string): string | undefined {
  try {
    const url = new URL(input);
    if (!["http:", "https:"].includes(url.protocol) || !isYouTubeHost(url.hostname)) return;
    const parts = url.pathname.split("/").filter(Boolean);
    const id = url.hostname === "youtu.be"
      ? parts.length === 1 ? parts[0] : undefined
      : url.pathname === "/watch"
        ? url.searchParams.get("v")
        : ["shorts", "embed", "live"].includes(parts[0]) && parts.length === 2
          ? parts[1]
          : undefined;
    return id && VIDEO_ID.test(id) ? id : undefined;
  } catch {
    return;
  }
}

export interface YouTubeMetadata {
  title: string;
  artist: string;
  artwork?: string;
}

export async function readYouTubeMetadata(videoId: string): Promise<YouTubeMetadata> {
  if (!VIDEO_ID.test(videoId)) throw new Error("올바른 YouTube 영상 주소가 아닙니다.");
  const endpoint = new URL("https://www.youtube.com/oembed");
  endpoint.searchParams.set("url", `https://www.youtube.com/watch?v=${videoId}`);
  endpoint.searchParams.set("format", "json");
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("YouTube 영상 정보를 가져오지 못했어요. 비공개·삭제된 영상인지 확인해 주세요.");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object") throw new Error("YouTube 영상 정보가 올바르지 않습니다.");
  const { title, author_name, thumbnail_url } = data as Record<string, unknown>;
  if (typeof title !== "string" || !title.trim() || typeof author_name !== "string" || !author_name.trim())
    throw new Error("YouTube 영상에 제목 또는 채널 정보가 없습니다.");
  let artwork: string | undefined;
  if (typeof thumbnail_url === "string") {
    try {
      const thumbnail = new URL(thumbnail_url);
      if (thumbnail.protocol === "https:" && /(^|\.)(ytimg\.com|youtube\.com)$/.test(thumbnail.hostname)) artwork = thumbnail.href;
    } catch { /* Metadata can still be used without an image. */ }
  }
  return { title: title.trim().slice(0, 300), artist: author_name.trim().slice(0, 300), artwork };
}

export function createYouTubeTrack(videoId: string, title: string, metadata?: YouTubeMetadata): Track {
  const track: Track = {
    id: crypto.randomUUID(),
    title: title.trim() || metadata?.title || `YouTube · ${videoId}`,
    artist: metadata?.artist || "YouTube",
    artwork: metadata?.artwork,
    album: "",
    genre: "",
    duration: 0,
    source: "youtube",
    url: `https://www.youtube.com/watch?v=${videoId}`,
    format: "YouTube",
    size: 0,
    favorite: false,
    addedAt: Date.now(),
    analysis: "unavailable",
    lyricsStatus: "none",
    lyricsVersion: LYRICS_VERSION,
    note: "YouTube 영상으로 재생합니다. 파형·자동 BPM 분석·내장 가사는 지원하지 않습니다.",
  };
  return { ...track, initialInfo: captureTrackInfo(track), ...(title.trim() && title.trim() !== (metadata?.title || `YouTube · ${videoId}`) ? {userEdits: {title: title.trim()}} : {}) };
}
