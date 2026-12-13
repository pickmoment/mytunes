import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { Track } from "./types";
import type { PlaybackMedia } from "./youtube-media";

interface MediaSessionOptions {
  track?: Track;
  playing: boolean;
  getMedia: () => PlaybackMedia | null;
  getTrack?: () => Track | undefined;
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
  const refresh = useRef<(() => void) | undefined>(undefined);
  const metadataKey = useRef<string | undefined>(undefined);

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
    actions.forEach(action => optionalUpdate(() => session.setActionHandler(action, details => {
      // Media Session callbacks run outside React. Commit the new YouTube
      // transport now, even when background rendering is being deferred.
      flushSync(() => handlers[action]!(details));
      refresh.current?.();
    })));
    return () => {
      actions.forEach(action => optionalUpdate(() => session.setActionHandler(action, null)));
    };
  }, [session, active]);

  useEffect(() => {
    if (!session) return;
    const media = getMedia();
    const update = () => {
      // Resolve the live transport and track, rather than the last React
      // render: native audio can change while background UI work is deferred.
      const current = latest.current;
      const liveMedia = current.getMedia();
      const liveTrack = current.getTrack ? current.getTrack() : current.track;
      const matching = !!liveTrack && liveMedia?.dataset.trackId === liveTrack.id;
      const key = JSON.stringify(liveTrack
        ? [liveTrack.id, liveTrack.title, liveTrack.artist, liveTrack.album, liveTrack.artwork]
        : null);
      if (key !== metadataKey.current || (liveTrack && !session.metadata)) {
        optionalUpdate(() => {
          if (!liveTrack || typeof MediaMetadata === "undefined") session.metadata = null;
          else {
            const metadata = { title: liveTrack.title, artist: liveTrack.artist, album: liveTrack.album };
            try {
              session.metadata = new MediaMetadata({ ...metadata,
                artwork: liveTrack.artwork ? [{ src: liveTrack.artwork }] : [],
              });
            } catch {
              session.metadata = new MediaMetadata(metadata);
            }
          }
          metadataKey.current = key;
        });
      }
      // Publish state and position after metadata: replacing metadata may
      // reset the OS timeline. Media events also run without a React commit.
      optionalUpdate(() => {
        session.playbackState = !liveTrack ? "none" : matching
          ? liveMedia.paused || liveMedia.ended ? "paused" : "playing"
          : current.playing ? "playing" : "paused";
      });
      if (!session.setPositionState) return;
      optionalUpdate(() => {
        const mediaDuration = liveMedia?.duration;
        const duration = mediaDuration && Number.isFinite(mediaDuration) && mediaDuration > 0
          ? mediaDuration : liveTrack?.duration;
        if (!matching || !duration || !Number.isFinite(duration) || duration <= 0 ||
          !Number.isFinite(liveMedia.currentTime)) {
          session.setPositionState();
          return;
        }
        session.setPositionState({
          duration,
          playbackRate: Number.isFinite(liveMedia.playbackRate) && liveMedia.playbackRate > 0 ? liveMedia.playbackRate : 1,
          position: Math.max(0, Math.min(liveMedia.currentTime, duration)),
        });
      });
    };
    const events = ["timeupdate", "durationchange", "loadedmetadata", "seeking", "seeked", "ratechange", "emptied", "ended", "play", "pause", "playing"];
    refresh.current = update;
    update();
    events.forEach(event => media?.addEventListener(event, update));
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      events.forEach(event => media?.removeEventListener(event, update));
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
      if (refresh.current === update) refresh.current = undefined;
    };
  }, [session, getMedia, track?.id, track?.title, track?.artist, track?.album, track?.artwork, track?.duration, playing]);

  useEffect(() => () => {
    if (!session) return;
    metadataKey.current = undefined;
    optionalUpdate(() => { session.metadata = null; });
    optionalUpdate(() => { session.playbackState = "none"; });
    if (session.setPositionState) optionalUpdate(() => session.setPositionState());
  }, [session]);
}
