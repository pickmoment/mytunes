import type { Track } from "./types";
import { youtubeVideoId } from "./youtube";

export function isLinkTrack(track: Track) { return (track.source === "url" || track.source === "youtube") && !!track.url; }
export function linkIdentity(track: Track) {
  const videoId = track.source === "youtube" ? youtubeVideoId(track.url || "") : undefined;
  return videoId ? `youtube:${videoId}:${track.youtubeStart ?? "full"}:${track.youtubeEnd ?? "full"}` : `url:${track.url}`;
}
