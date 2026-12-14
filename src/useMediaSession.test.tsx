// @vitest-environment happy-dom
import { act, StrictMode, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useMediaSession } from "./useMediaSession";
import { YouTubeMedia } from "./youtube-media";
import type { PlaybackMedia } from "./youtube-media";
import type { Track } from "./types";

const song = { id: "one", title: "Summer", artist: "Artist", album: "Lemonade", artwork: "https://example.com/cover.jpg" } as Track;
let track: Track | undefined;
let playing: boolean;
let media: PlaybackMedia;
let root: Root;
let unmounted: boolean;
let handlers: Map<MediaSessionAction, MediaSessionActionHandler>;
let session: {
  metadata: MediaMetadata | null;
  playbackState: MediaSessionPlaybackState;
  setActionHandler: ReturnType<typeof vi.fn>;
  setPositionState: ReturnType<typeof vi.fn>;
};
let actions: { play: ReturnType<typeof vi.fn<() => void>>; pause: ReturnType<typeof vi.fn<() => void>>;
  previous: ReturnType<typeof vi.fn<() => void>>; next: ReturnType<typeof vi.fn<() => void>>;
  seekTo: ReturnType<typeof vi.fn<(seconds: number) => void>> };
const getMedia = () => media;
function Harness() {
  useMediaSession({ track, playing, getMedia, ...actions });
  return null;
}
async function render() { await act(async () => root.render(<StrictMode><Harness /></StrictMode>)); }
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("MediaMetadata", class { constructor(init: MediaMetadataInit) { Object.assign(this, init); } });
  handlers = new Map();
  session = {
    metadata: null, playbackState: "none",
    setActionHandler: vi.fn((action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      if (handler) handlers.set(action, handler);
      else handlers.delete(action);
    }),
    setPositionState: vi.fn(),
  };
  vi.stubGlobal("navigator", { mediaSession: session });
  actions = { play: vi.fn(), pause: vi.fn(), previous: vi.fn(), next: vi.fn(), seekTo: vi.fn() };
  track = song;
  playing = true;
  media = Object.assign(new EventTarget(), {
    dataset: { trackId: "one" }, currentTime: 25, duration: 100, playbackRate: 1,
    paused: false, ended: false, readyState: 4, volume: 0.7, muted: false,
    play: vi.fn(async () => {}), pause: vi.fn(),
  });
  unmounted = false;
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  if (!unmounted) await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("publishes song details, artwork and playback state, and refreshes edited metadata", async () => {
  await render();
  expect(session.metadata).toMatchObject({ title: "Summer", artist: "Artist", album: "Lemonade", artwork: [{ src: song.artwork }] });
  expect(session.playbackState).toBe("playing");
  track = { ...song, title: "Edited", artwork: undefined };
  playing = false;
  Object.defineProperty(media, "paused", { configurable: true, value: true });
  await render();
  expect(session.metadata).toMatchObject({ title: "Edited", artwork: [] });
  expect(session.playbackState).toBe("paused");
});

it("updates the OS clock and playback state from media events without a React render", async () => {
  await render();
  media.currentTime = 37;
  Object.defineProperty(media, "paused", { configurable: true, value: true });
  media.dispatchEvent(new Event("pause"));
  expect(session.playbackState).toBe("paused");
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 100, playbackRate: 1, position: 37 });
  Object.defineProperty(media, "paused", { configurable: true, value: false });
  media.dispatchEvent(new Event("playing"));
  expect(session.playbackState).toBe("playing");
});

it("republishes the timeline after metadata is replaced and on return from background", async () => {
  await render();
  session.setPositionState.mockClear();
  track = { ...song, title: "New title" };
  await render();
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 100, playbackRate: 1, position: 25 });
  session.setPositionState.mockClear();
  session.metadata = null;
  media.currentTime = 45;
  document.dispatchEvent(new Event("visibilitychange"));
  expect(session.metadata).toMatchObject({ title: "New title" });
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 100, playbackRate: 1, position: 45 });
  media.currentTime = 50;
  window.dispatchEvent(new Event("pageshow"));
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 100, playbackRate: 1, position: 50 });
});

it("uses the live track when native audio switches before the background UI has rendered", async () => {
  let liveTrack = song;
  function LiveHarness() {
    useMediaSession({ track: song, playing, getMedia, getTrack: () => liveTrack, ...actions });
    return null;
  }
  await act(async () => root.render(<LiveHarness />));
  liveTrack = { ...song, id: "two", title: "Next song", duration: 180 };
  media.dataset.trackId = "two";
  media.currentTime = 2;
  Object.defineProperty(media, "duration", { configurable: true, value: NaN });
  media.dispatchEvent(new Event("loadedmetadata"));
  expect(session.metadata).toMatchObject({ title: "Next song" });
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 180, playbackRate: 1, position: 2 });
});

it("commits external next-track commands before returning to the OS", async () => {
  let committed = "one";
  function BackgroundHarness() {
    const [id, setId] = useState("one");
    useEffect(() => { committed = id; }, [id]);
    useMediaSession({ track: { ...song, id }, playing, getMedia, ...actions,
      next: () => setId("two"),
    });
    return null;
  }
  await act(async () => root.render(<BackgroundHarness />));
  await act(async () => {
    handlers.get("nexttrack")!({ action: "nexttrack" });
    expect(committed).toBe("two");
  });
});

it("routes system controls through the latest playback callbacks and validates seek details", async () => {
  await render();
  const next = vi.fn();
  actions = { ...actions, next };
  await render();
  for (const action of ["play", "pause", "previoustrack", "nexttrack"] as const)
    handlers.get(action)!({ action });
  expect(actions.play).toHaveBeenCalledOnce();
  expect(actions.pause).toHaveBeenCalledOnce();
  expect(actions.previous).toHaveBeenCalledOnce();
  expect(next).toHaveBeenCalledOnce();
  expect(handlers.has("seekbackward")).toBe(false);
  expect(handlers.has("seekforward")).toBe(false);
  handlers.get("seekto")!({ action: "seekto", seekTime: 42 });
  handlers.get("seekto")!({ action: "seekto", seekTime: NaN });
  handlers.get("seekto")!({ action: "seekto" });
  expect(actions.seekTo).toHaveBeenCalledExactlyOnceWith(42);
});

it("lets Chrome use the native audio clock without overriding it on every time update", async () => {
  const audio = document.createElement("audio");
  audio.dataset.trackId = "one";
  Object.defineProperties(audio, {
    duration: { value: 100, configurable: true },
    paused: { value: false, configurable: true },
  });
  audio.currentTime = 12;
  media = audio;
  await render();
  expect(session.setPositionState).toHaveBeenLastCalledWith();
  session.setPositionState.mockClear();
  audio.currentTime = 25;
  audio.dispatchEvent(new Event("timeupdate"));
  audio.currentTime = 38;
  audio.dispatchEvent(new Event("timeupdate"));
  expect(session.setPositionState).not.toHaveBeenCalled();
  expect(session.playbackState).toBe("playing");
});

it("updates the notification title as native audio crosses markers without disturbing the OS clock", async () => {
  track = { ...song, duration: 100, markers: [{ id: "intro", time: 10, title: "Intro" }, { id: "two", time: 30 }] };
  const audio = document.createElement("audio");
  audio.dataset.trackId = song.id;
  media = audio;
  await render();
  const metadata = session.metadata;
  expect(metadata?.title).toBe("Summer");
  session.setPositionState.mockClear();
  audio.currentTime = 10;
  audio.dispatchEvent(new Event("timeupdate"));
  expect(session.metadata).toBe(metadata);
  expect(session.metadata?.title).toBe("Intro · Summer");
  audio.currentTime = 35;
  audio.dispatchEvent(new Event("timeupdate"));
  expect(session.metadata?.title).toBe("2번 마커 · Summer");
  audio.currentTime = 5;
  audio.dispatchEvent(new Event("seeked"));
  expect(session.metadata?.title).toBe("Summer");
  expect(session.setPositionState).not.toHaveBeenCalled();
});

it("uses a YouTube segment's relative playback position for its notification title", async () => {
  track = { ...song, id: "video", source: "youtube", duration: 30, markers: [{ id: "cue", time: 10, title: "Chorus" }] };
  media = new YouTubeMedia("video", 60, 90);
  await render();
  media.currentTime = 12;
  expect(session.metadata?.title).toBe("Chorus · Summer");
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 30, playbackRate: 1, position: 12 });
  track = { ...track, markers: [{ id: "cue", time: 10, title: "Edited marker" }] };
  await render();
  expect(session.metadata?.title).toBe("Edited marker · Summer");
});

it("restores previous/next actions when a video starts and keeps the relative video position", async () => {
  track = { ...song, id: "video", source: "youtube" };
  media = new YouTubeMedia("video", 60, 90);
  media.currentTime = 7;
  await render();
  handlers.clear();
  media.dispatchEvent(new Event("playing"));
  expect(handlers.has("previoustrack")).toBe(true);
  expect(handlers.has("nexttrack")).toBe(true);
  expect(handlers.has("seekbackward")).toBe(false);
  expect(handlers.has("seekforward")).toBe(false);
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 30, playbackRate: 1, position: 7 });
});

it("updates position and speed from media events, clamps position and clears invalid durations", async () => {
  await render();
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 100, playbackRate: 1, position: 25 });
  media.currentTime = 500;
  media.playbackRate = 1.5;
  media.dispatchEvent(new Event("ratechange"));
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 100, playbackRate: 1.5, position: 100 });
  for (const duration of [0, NaN, Infinity, -1]) {
    Object.defineProperty(media, "duration", { configurable: true, value: duration });
    media.dispatchEvent(new Event("durationchange"));
    expect(session.setPositionState).toHaveBeenLastCalledWith();
  }
});

it("clears stale positions during track switches and uses the YouTube segment clock", async () => {
  await render();
  track = { ...song, id: "video" };
  await render();
  expect(session.setPositionState).toHaveBeenLastCalledWith();
  const old = media;
  media = new YouTubeMedia("video", 60, 90);
  media.currentTime = 12;
  // getMedia is stable; a track change also reconnects the event subscription.
  await act(async () => root.render(null));
  await render();
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 30, playbackRate: 1, position: 12 });
  const count = session.setPositionState.mock.calls.length;
  old.dispatchEvent(new Event("timeupdate"));
  expect(session.setPositionState).toHaveBeenCalledTimes(count);
  media.currentTime = 20;
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 30, playbackRate: 1, position: 20 });
});

it("clears metadata, position and action handlers when a track is removed and on unmount", async () => {
  await render();
  track = undefined;
  await render();
  expect(session.metadata).toBeNull();
  expect(session.playbackState).toBe("none");
  expect(handlers.size).toBe(0);
  track = song;
  await render();
  await act(async () => root.unmount());
  unmounted = true;
  expect(session.metadata).toBeNull();
  expect(session.playbackState).toBe("none");
  expect(handlers.size).toBe(0);
  session.setPositionState.mockClear();
  media.dispatchEvent(new Event("timeupdate"));
  expect(session.setPositionState).not.toHaveBeenCalled();
});

it("does not register controls before selecting a track", async () => {
  track = undefined;
  await render();
  expect(handlers.size).toBe(0);
  expect(session.playbackState).toBe("none");
});

it("continues when optional actions, position state or artwork are unsupported", async () => {
  session.setActionHandler.mockImplementation((action: MediaSessionAction, handler: MediaSessionActionHandler) => {
    if (action === "seekto") throw Error("Unsupported");
    if (handler) handlers.set(action, handler);
    else handlers.delete(action);
  });
  session.setPositionState.mockImplementation(() => { throw Error("Unsupported"); });
  vi.stubGlobal("MediaMetadata", class {
    constructor(init: MediaMetadataInit) {
      if (init.artwork) throw Error("Invalid artwork");
      Object.assign(this, init);
    }
  });
  await render();
  expect(session.metadata).toMatchObject({ title: "Summer" });
  expect(handlers.has("nexttrack")).toBe(true);
  handlers.get("nexttrack")!({ action: "nexttrack" });
  expect(actions.next).toHaveBeenCalledOnce();
});

it("ignores browsers without Media Session or optional metadata and position APIs", async () => {
  vi.stubGlobal("navigator", {});
  await render();
  expect(session.setActionHandler).not.toHaveBeenCalled();
  vi.stubGlobal("navigator", { mediaSession: { setActionHandler: session.setActionHandler } });
  vi.stubGlobal("MediaMetadata", undefined);
  await render();
  expect(handlers.has("play")).toBe(true);
});
