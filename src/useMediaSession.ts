import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { markerTitleAt, trackMarkers, trackTitleWithMarker } from "./markers";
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
  const registerActions = useRef<(() => void) | undefined>(undefined);
  const positionMode = useRef<"native" | "custom" | undefined>(undefined);

  useEffect(() => {
    if (!session || !active) return;
    const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
      play: () => latest.current.play(),
      pause: () => latest.current.pause(),
      previoustrack: () => latest.current.previous(),
      nexttrack: () => latest.current.next(),
      seekto: details => {
        if (details.seekTime !== undefined && Number.isFinite(details.seekTime))
          latest.current.seekTo(details.seekTime);
      },
    };
    const actions = Object.keys(handlers) as MediaSessionAction[];
    const register = () => {
      // Reserve transport buttons for tracks, including video tracks, rather
      // than advertising competing skip-seconds actions to Android Chrome.
      for (const action of ["seekbackward", "seekforward"] as const)
        optionalUpdate(() => session.setActionHandler(action, null));
      actions.forEach(action => optionalUpdate(() => session.setActionHandler(action, details => {
        // Media Session callbacks run outside React. Commit the new YouTube
        // transport now, even when background rendering is being deferred.
        flushSync(() => handlers[action]!(details));
        refresh.current?.();
      })));
    };
    registerActions.current = register;
    register();
    return () => {
      if (registerActions.current === register) registerActions.current = undefined;
      actions.forEach(action => optionalUpdate(() => session.setActionHandler(action, null)));
    };
  }, [session, active, track?.id, track?.source]);

  useEffect(() => {
    if (!session) return;
    const media = getMedia();
    const update = (event?: Event) => {
      if (event?.type === "playing" || event?.type === "visibilitychange" || event?.type === "pageshow")
        registerActions.current?.();
      // Resolve the live transport and track, rather than the last React
      // render: native audio can change while background UI work is deferred.
      const current = latest.current;
      const liveMedia = current.getMedia();
      const liveTrack = current.getTrack ? current.getTrack() : current.track;
      const matching = !!liveTrack && liveMedia?.dataset.trackId === liveTrack.id;
      const markerTitle = matching ? markerTitleAt(trackMarkers(liveTrack), liveMedia.currentTime) : undefined;
      const title = liveTrack ? trackTitleWithMarker(liveTrack.title.trim(), markerTitle) : "";
      const key = JSON.stringify(liveTrack
        ? [liveTrack.id, liveTrack.title, liveTrack.artist, liveTrack.album, liveTrack.artwork]
        : null);
      if (key !== metadataKey.current || (liveTrack && !session.metadata)) {
        optionalUpdate(() => {
          if (!liveTrack || typeof MediaMetadata === "undefined") session.metadata = null;
          else {
            const metadata = { title, artist: liveTrack.artist, album: liveTrack.album };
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
      } else if (session.metadata && session.metadata.title !== title) {
        // Change just the title so a marker transition keeps the existing OS metadata and clock.
        optionalUpdate(() => { if (session.metadata) session.metadata.title = title; });
      }
      // Publish state and position after metadata: replacing metadata may
      // reset the OS timeline. Media events also run without a React commit.
      optionalUpdate(() => {
        const state = !liveTrack ? "none" : matching
          ? liveMedia.paused || liveMedia.ended ? "paused" : "playing"
          : current.playing ? "playing" : "paused";
        if (session.playbackState !== state) session.playbackState = state;
      });
      if (!session.setPositionState) return;
      const native = typeof HTMLMediaElement !== "undefined" && liveMedia instanceof HTMLMediaElement;
      if (native) {
        // Clearing our override lets Chrome track the HTMLMediaElement clock
        // natively, including while Android throttles the page's JavaScript.
        if (positionMode.current !== "native") optionalUpdate(() => {
          session.setPositionState();
          positionMode.current = "native";
        });
        return;
      }
      optionalUpdate(() => {
        positionMode.current = "custom";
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
  }, [session, getMedia, track?.id, track?.title, track?.artist, track?.album, track?.artwork, track?.duration, track?.markers, playing]);

  useEffect(() => () => {
    if (!session) return;
    metadataKey.current = undefined;
    positionMode.current = undefined;
    optionalUpdate(() => { session.metadata = null; });
    optionalUpdate(() => { session.playbackState = "none"; });
    if (session.setPositionState) optionalUpdate(() => session.setPositionState());
  }, [session]);
}
