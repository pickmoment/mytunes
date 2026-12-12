import type { Track } from "./types";
import { createYouTubeTrack } from "./youtube";

export const CHANNELS_STORAGE_KEY = "mytunes-youtube-channels";

export interface YouTubeChannel {
  url: string;
  name: string;
  channelId?: string;
  videos?: ChannelVideo[];
  checkedAt?: number;
}
export interface ChannelVideo {
  id: string;
  title: string;
  artist: string;
  publishedAt: string;
}
export function channelVideoTrack(video: ChannelVideo): Track {
  return { ...createYouTubeTrack(video.id, "", { title: video.title, artist: video.artist, artwork: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg` }),
    id: `youtube-channel:${video.id}`, addedAt: Date.parse(video.publishedAt) || 0 };
}

export function isChannelTrack(track: Track | undefined) {
  return !!track?.id.startsWith("youtube-channel:");
}

export function channelTracks(channels: YouTubeChannel[]): Track[] {
  const videos = new Map(channels.flatMap(channel => channel.videos || []).map(video => [video.id, video]));
  return [...videos.values()].sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0)).map(channelVideoTrack);
}
const CHANNEL_ID = /^UC[\w-]{22}$/;

export function parseYouTubeChannel(input: string): YouTubeChannel {
  let url: URL;
  try {
    url = new URL(input.trim().startsWith("@") ? `https://www.youtube.com/${input.trim()}` : input.trim());
  } catch { throw new Error("YouTube 채널 주소 또는 @핸들을 입력해 주세요."); }
  if (!["https:", "http:"].includes(url.protocol) || !["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname) || url.username || url.password || url.port)
    throw new Error("YouTube 채널 주소 또는 @핸들을 입력해 주세요.");
  let path: string;
  try { path = decodeURIComponent(url.pathname).replace(/\/+$/, ""); }
  catch { throw new Error("채널 주소를 확인해 주세요."); }
  // Channel tabs all refer to the same subscription.
  path = path.replace(/\/(videos|shorts|streams|featured|playlists|community|about)$/, "");
  const id = path.match(/^\/channel\/(UC[\w-]{22})$/)?.[1];
  // YouTube permits different handle lengths for some non-Latin languages.
  const handle = path.match(/^\/@([^\s/?#@]{1,100})$/u)?.[1];
  if (!id && !handle) throw new Error("youtube.com/@채널핸들 또는 youtube.com/channel/UC… 주소를 사용해 주세요.");
  return { url: `https://www.youtube.com/${id ? `channel/${id}` : `@${encodeURIComponent(handle!)}`}`, name: id || `@${handle}`, ...(id ? { channelId: id } : {}) };
}

export function channelIdentity(channel: YouTubeChannel) {
  const parsed = parseYouTubeChannel(channel.url);
  return parsed.channelId || decodeURIComponent(parsed.url).toLocaleLowerCase("en-US");
}

export function sameYouTubeChannel(a: YouTubeChannel, b: YouTubeChannel) {
  const aId = a.channelId || parseYouTubeChannel(a.url).channelId;
  const bId = b.channelId || parseYouTubeChannel(b.url).channelId;
  return channelIdentity(a) === channelIdentity(b) || !!(aId && bId && aId === bId);
}

export function loadYouTubeChannels(): YouTubeChannel[] {
  const raw: unknown = JSON.parse(localStorage.getItem(CHANNELS_STORAGE_KEY) || "[]");
  if (!Array.isArray(raw)) throw new Error("저장한 채널 목록을 읽지 못했어요.");
  const seen = new Set<string>();
  return raw.map((item: unknown) => {
    if (!item || typeof item !== "object") throw new Error("저장한 채널 목록을 읽지 못했어요.");
    const value = item as Record<string, unknown>;
    if (typeof value.url !== "string" || typeof value.name !== "string") throw new Error("저장한 채널 목록을 읽지 못했어요.");
    const parsed = parseYouTubeChannel(value.url);
    return { ...parsed, name: value.name.trim().slice(0, 100) || parsed.name,
      videos: Array.isArray(value.videos) ? value.videos.filter((video): video is ChannelVideo =>
        !!video && typeof video === "object" && typeof video.id === "string" && /^[\w-]{11}$/.test(video.id) &&
        typeof video.title === "string" && typeof video.artist === "string" && typeof video.publishedAt === "string").slice(0, 20) : [],
      checkedAt: typeof value.checkedAt === "number" && Number.isFinite(value.checkedAt) ? value.checkedAt : undefined,
      ...(typeof value.channelId === "string" && CHANNEL_ID.test(value.channelId) ? { channelId: value.channelId } : {}) };
  }).filter(channel => {
    const identity = channelIdentity(channel);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

export function saveYouTubeChannels(channels: YouTubeChannel[]) {
  localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(channels));
}

interface ApiItem {
  id?: string;
  snippet?: { title?: string; channelTitle?: string; publishedAt?: string; resourceId?: { videoId?: string } };
  contentDetails?: { relatedPlaylists?: { uploads?: string }; videoPublishedAt?: string };
  status?: { privacyStatus?: string };
}
async function youtubeApi(resource: string, parameters: Record<string, string>, key: string, signal: AbortSignal): Promise<ApiItem[]> {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${resource}`);
  url.search = new URLSearchParams({ ...parameters, key: key.trim() }).toString();
  let response: Response;
  try { response = await fetch(url, { signal }); }
  catch (error) {
    if (signal.aborted) throw error;
    throw new Error("YouTube에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
  }
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) throw new Error("YouTube API 키를 확인해 주세요.");
    if (response.status === 403) throw new Error("YouTube API 접근이 제한됐어요. API 활성화·키의 웹사이트 제한·일일 할당량을 확인해 주세요.");
    throw new Error("채널 영상을 가져오지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
  const data = await response.json();
  if (!Array.isArray(data.items)) throw new Error("YouTube 응답을 읽지 못했어요.");
  return data.items;
}

export async function readChannelUploads(channel: YouTubeChannel, key: string, signal: AbortSignal): Promise<{ channel: YouTubeChannel; videos: ChannelVideo[] }> {
  if (!key.trim()) throw new Error("최근 업로드를 보려면 YouTube Data API 키를 입력해 주세요.");
  const parsed = parseYouTubeChannel(channel.url);
  const channelId = parsed.channelId || channel.channelId;
  const channels = await youtubeApi("channels", {
    part: "snippet,contentDetails",
    ...(channelId ? { id: channelId } : { forHandle: decodeURIComponent(new URL(parsed.url).pathname.slice(1)) }),
  }, key, signal);
  const found = channels[0];
  if (!found?.id || !CHANNEL_ID.test(found.id) || !found.snippet?.title || !found.contentDetails?.relatedPlaylists?.uploads)
    throw new Error("채널을 찾지 못했어요. 주소와 공개 상태를 확인해 주세요.");
  const items = await youtubeApi("playlistItems", { part: "snippet,contentDetails,status", playlistId: found.contentDetails.relatedPlaylists.uploads, maxResults: "20" }, key, signal);
  const seen = new Set<string>();
  const videos: ChannelVideo[] = [];
  for (const item of items) {
    const snippet = item.snippet;
    const id = snippet?.resourceId?.videoId;
    if (!id || !/^[\w-]{11}$/.test(id) || !snippet?.title || item.status?.privacyStatus !== "public" || seen.has(id)) continue;
    seen.add(id);
    videos.push({ id, title: snippet.title, artist: found.snippet.title, publishedAt: item.contentDetails?.videoPublishedAt || snippet.publishedAt || "" });
  }
  return { channel: { ...channel, channelId: found.id, name: found.snippet.title, videos, checkedAt: Date.now() }, videos };
}
