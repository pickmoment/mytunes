import { channelVideoTrack, channelTracks, loadYouTubeChannels } from "./youtube-channels";
import type { ChannelVideo } from "./youtube-channels";

export const SAVED_CHANNEL_VIDEOS_KEY = "mytunes-saved-channel-videos";

export function loadSavedChannelVideos(): ChannelVideo[] {
  const data: unknown = JSON.parse(localStorage.getItem(SAVED_CHANNEL_VIDEOS_KEY) || "[]");
  if (!Array.isArray(data) || data.some(video => !video || typeof video !== "object" ||
    typeof video.id !== "string" || !/^[\w-]{11}$/.test(video.id) || typeof video.title !== "string" ||
    typeof video.artist !== "string" || typeof video.publishedAt !== "string"))
    throw new Error("저장한 영상을 읽지 못했어요. 브라우저 저장소를 확인해 주세요.");
  return [...new Map((data as ChannelVideo[]).map(video => [video.id, video])).values()];
}

export function saveChannelVideos(videos: ChannelVideo[]) {
  // Persist metadata only; no media files, API keys or library state.
  localStorage.setItem(SAVED_CHANNEL_VIDEOS_KEY, JSON.stringify(videos.map(({ id, title, artist, publishedAt }) => ({ id, title, artist, publishedAt }))));
}

export function loadChannelPlaybackTracks() {
  let recent: ReturnType<typeof channelTracks> = [];
  let saved: ReturnType<typeof channelTracks> = [];
  try { recent = channelTracks(loadYouTubeChannels()); } catch { /* Other channel data can still play. */ }
  try { saved = loadSavedChannelVideos().map(channelVideoTrack); } catch { /* The channel page reports storage errors. */ }
  return [...new Map([...saved, ...recent].map(track => [track.id, track])).values()];
}

