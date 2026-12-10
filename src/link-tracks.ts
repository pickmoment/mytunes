import type { Track } from "./types";
import { youtubeVideoId } from "./youtube";
import { dropboxFile } from "./dropbox";

export function isLinkTrack(track: Track) { return (track.source === "url" || track.source === "youtube") && !!track.url; }
export function linkIdentity(track: Pick<Track, "source" | "url" | "youtubeStart" | "youtubeEnd">) {
  const videoId = track.source === "youtube" ? youtubeVideoId(track.url || "") : undefined;
  if (track.source === "url" && track.url) {
    try {
      const file = dropboxFile(new URL(track.url));
      if (file) return `dropbox:${file.kind}:${file.id}`;
    } catch { /* Preserve the identity of other existing URLs. */ }
  }
  return videoId ? `youtube:${videoId}:${track.youtubeStart ?? "full"}:${track.youtubeEnd ?? "full"}` : `url:${track.url}`;
}

export function uniqueLinkTracks(tracks: Track[], existing: Track[] = []): Track[] {
  const seen = new Set(existing.filter(isLinkTrack).map(linkIdentity));
  return tracks.filter((track) => {
    const key = linkIdentity(track);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
