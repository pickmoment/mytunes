import { useEffect, useRef } from "react";
import type { Track } from "./types";
import type { PlaybackMedia } from "./youtube-media";

interface MediaSessionOptions {
  track?: Track;
  playing: boolean;
  getMedia: () => PlaybackMedia | null;
  play: () => void;
  pause: () => void;
  previous: () => void;
  next: () => void;
  seekBy: (seconds: number) => void;
  seekTo: (seconds: number) => void;
}

// Browsers support different subsets of Media Session, sometimes throwing
// for individual actions. System controls must never interrupt app playback.
function optionalUpdate(update: () => void) {
  try { update(); } catch { /* Unsupported by this browser or media source. */ }
}

export function useMediaSession(options: MediaSessionOptions) {
  const latest = useRef(options);
  latest.current = options;
  const session = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
  const { track, playing, getMedia } = options;
  const active = !!track;

  useEffect(() => {
    if (!session || !active) return;
    const offset = (details: MediaSessionActionDetails) =>
      Number.isFinite(details.seekOffset) && details.seekOffset! > 0 ? details.seekOffset! : 10;
    const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
      play: () => latest.current.play(),
      pause: () => latest.current.pause(),
      previoustrack: () => latest.current.previous(),
      nexttrack: () => latest.current.next(),
      seekbackward: details => latest.current.seekBy(-offset(details)),
      seekforward: details => latest.current.seekBy(offset(details)),
      seekto: details => {
        if (details.seekTime !== undefined && Number.isFinite(details.seekTime))
          latest.current.seekTo(details.seekTime);
      },
    };
    const actions = Object.keys(handlers) as MediaSessionAction[];
    actions.forEach(action => optionalUpdate(() => session.setActionHandler(action, handlers[action]!)));
    return () => {
      actions.forEach(action => optionalUpdate(() => session.setActionHandler(action, null)));
    };
  }, [session, active]);

  useEffect(() => {
    if (!session) return;
    if (!track || typeof MediaMetadata === "undefined") {
      optionalUpdate(() => { session.metadata = null; });
      return;
    }
    const metadata: MediaMetadataInit = {
      title: track.title,
      artist: track.artist,
      album: track.album,
    };
    optionalUpdate(() => {
      // An invalid artwork URL must not prevent the song details from updating.
      try {
        session.metadata = new MediaMetadata({ ...metadata,
          artwork: track.artwork ? [{ src: track.artwork }] : [],
        });
      } catch {
        session.metadata = new MediaMetadata(metadata);
      }
    });
  }, [session, track?.id, track?.title, track?.artist, track?.album, track?.artwork]);

  useEffect(() => {
    if (!session) return;
    optionalUpdate(() => { session.playbackState = active ? playing ? "playing" : "paused" : "none"; });
  }, [session, active, playing]);

  useEffect(() => {
    if (!session?.setPositionState) return;
    const media = getMedia();
    const update = () => {
      optionalUpdate(() => {
        const duration = media?.duration;
        if (!track || media?.dataset.trackId !== track.id || !duration ||
          !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(media.currentTime)) {
          session.setPositionState();
          return;
        }
        session.setPositionState({
          duration,
          playbackRate: Number.isFinite(media.playbackRate) && media.playbackRate > 0 ? media.playbackRate : 1,
          position: Math.max(0, Math.min(media.currentTime, duration)),
        });
      });
    };
    const events = ["timeupdate", "durationchange", "loadedmetadata", "seeked", "ratechange", "emptied", "ended", "pause", "playing"];
    update();
    events.forEach(event => media?.addEventListener(event, update));
    return () => {
      events.forEach(event => media?.removeEventListener(event, update));
      optionalUpdate(() => session.setPositionState());
    };
  }, [session, getMedia, track?.id]);

  useEffect(() => () => {
    if (!session) return;
    optionalUpdate(() => { session.metadata = null; });
    optionalUpdate(() => { session.playbackState = "none"; });
  }, [session]);
}
