// @vitest-environment happy-dom
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayback, type Playback } from "./usePlayback";
import { useAudioPosition } from "./useAudioPosition";
import { storage } from "./storage";
import { LocalFileAccessError } from "./local-files";
import { PLAYBACK_SESSION_KEY, readPlaybackSession } from "./playback-session";
import { TRACK_PROGRESS_KEY, readTrackProgress } from "./track-progress";
import type { PlaybackSession } from "./playback-session";
import type { Track } from "./types";
import { channelVideoTrack, isChannelTrack } from "./youtube-channels";

vi.mock("./storage", () => ({
  storage: { blob: vi.fn(), recordPlay: vi.fn() },
}));
const song = (id: string): Track => ({
  id,
  title: id,
  artist: "Artist",
  album: "",
  genre: "",
  duration: 12,
  source: "local",
  format: "WAV",
  size: 10,
  favorite: false,
  addedAt: 1,
  analysis: "done",
});
let root: Root;
let container: HTMLDivElement;
let player: Playback;
let renders: number;
let play: ReturnType<typeof vi.fn<() => Promise<void>>>;
let paused: boolean;
let unmounted: boolean;
let ready = true;
let shouldRecord: ((track: Track) => boolean) | undefined;
const tracksRef = { current: [song("one"), song("two")] };
const notify = vi.fn();
const onRecord = vi.fn();
const onDuration = vi.fn();

function Progress() {
  const position = useAudioPosition(player.getMediaElement);
  return <output>{position}</output>;
}
function Harness() {
  renders++;
  player = usePlayback({
    ready,
    tracksRef,
    results: tracksRef.current,
    notify,
    onRecord,
    onDuration,
    shouldRecord,
  });
  return (
    <>
      <audio ref={player.audioRef} {...player.audioEvents} />
      <Progress />
    </>
  );
}
function configureAudio() {
  const audio = player.audioRef.current!;
  Object.defineProperties(audio, {
    duration: { configurable: true, value: 12 },
    readyState: { configurable: true, value: 4 },
    paused: { configurable: true, get: () => paused },
  });
  play = vi.fn<() => Promise<void>>(async () => {
    paused = false;
  });
  audio.play = play;
  audio.pause = vi.fn().mockImplementation(() => {
    paused = true;
  });
  audio.load = vi.fn();
}
it("adjusts volume in percentage steps, unmutes, and clamps to the media volume range", async () => {
  await act(async () => { player.setVolume(0.7); player.setMuted(true); });
  await act(async () => player.adjustVolume(0.05));
  expect(player.volume).toBe(0.75);
  expect(player.muted).toBe(false);
  expect(player.audioRef.current!.volume).toBe(0.75);
  await act(async () => { player.adjustVolume(-0.05); player.adjustVolume(-0.05); });
  expect(player.volume).toBe(0.65);
  await act(async () => player.adjustVolume(1));
  expect(player.volume).toBe(1);
  await act(async () => player.adjustVolume(-2));
  expect(player.volume).toBe(0);
});
it("plays previously saved Dropbox preview links through the direct file domain", async () => {
  tracksRef.current = [{ ...song("dropbox"), source: "url", url: "https://www.dropbox.com/scl/fi/file-id/song.mp3?rlkey=key&dl=0" }];
  await act(async () => player.startTrack("dropbox"));
  expect(player.audioRef.current!.src).toBe("https://dl.dropboxusercontent.com/scl/fi/file-id/song.mp3?rlkey=key");
  expect(play).toHaveBeenCalledOnce();
});
beforeEach(async () => {
  localStorage.clear();
  ready = true;
  shouldRecord = undefined;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: vi
      .fn()
      .mockReturnValueOnce("blob:first")
      .mockReturnValue("blob:second"),
    revokeObjectURL: vi.fn(),
  }));
  vi.mocked(storage.blob).mockResolvedValue(new Blob(["audio"]));
  vi.mocked(storage.recordPlay).mockResolvedValue([
    { id: "one", playCount: 1 },
  ]);
  tracksRef.current = [song("one"), song("two")];
  renders = 0;
  unmounted = false;
  paused = false;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Harness />));
  configureAudio();
});
afterEach(async () => {
  if (!unmounted) await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("playback controller", () => {
  it("advances repeated notification skips past a track whose local file is still loading", async () => {
    const handlers = new Map<MediaSessionAction, MediaSessionActionHandler>();
    vi.stubGlobal("navigator", { mediaSession: {
      setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        if (handler) handlers.set(action, handler);
        else handlers.delete(action);
      },
    } });
    tracksRef.current = [song("one"), song("two"), song("three")];
    await act(async () => player.startTrack("one", ["one", "two", "three"]));
    let resolveSecond!: (blob: Blob) => void;
    vi.mocked(storage.blob).mockImplementationOnce(() => new Promise(resolve => { resolveSecond = resolve; }));
    await act(async () => {
      handlers.get("nexttrack")!({ action: "nexttrack" });
      handlers.get("nexttrack")!({ action: "nexttrack" });
    });
    expect(player.currentId).toBe("three");
    await act(async () => resolveSecond(new Blob(["late audio"])));
    expect(player.currentId).toBe("three");
    expect(player.audioRef.current!.dataset.trackId).toBe("three");
  });

  it("connects notification controls to the current queue with idempotent play and pause", async () => {
    const handlers = new Map<MediaSessionAction, MediaSessionActionHandler>();
    vi.stubGlobal("navigator", { mediaSession: {
      setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        if (handler) handlers.set(action, handler);
        else handlers.delete(action);
      },
    } });
    await act(async () => player.startTrack("one", ["one", "two"]));
    await act(async () => handlers.get("nexttrack")!({ action: "nexttrack" }));
    expect(player.currentId).toBe("two");
    await act(async () => handlers.get("previoustrack")!({ action: "previoustrack" }));
    expect(player.currentId).toBe("one");
    const audio = player.audioRef.current!;
    audio.currentTime = 6;
    await act(async () => handlers.get("previoustrack")!({ action: "previoustrack" }));
    expect(audio.currentTime).toBe(0);
    expect(player.currentId).toBe("one");
    await act(async () => {
      handlers.get("pause")!({ action: "pause" });
      handlers.get("pause")!({ action: "pause" });
    });
    expect(paused).toBe(true);
    const playCalls = play.mock.calls.length;
    await act(async () => {
      handlers.get("play")!({ action: "play" });
      handlers.get("play")!({ action: "play" });
    });
    expect(paused).toBe(false);
    expect(play).toHaveBeenCalledTimes(playCalls + 1);
    await act(async () => handlers.get("seekto")!({ action: "seekto", seekTime: 999 }));
    expect(audio.currentTime).toBe(12);
  });

  it("discards file reads after the player is unmounted", async () => {
    let resolveBlob!: (blob: Blob) => void;
    vi.mocked(storage.blob).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveBlob = resolve;
        }),
    );
    let pending!: Promise<void>;
    await act(async () => {
      pending = player.startTrack("one");
    });
    await act(async () => {
      root.unmount();
      unmounted = true;
    });
    resolveBlob(new Blob(["audio"]));
    await pending;
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });

  it("pauses when the sleep timer expires and prevents advancing on ended", async () => {
    vi.useFakeTimers();
    await act(async () => {
      await player.startTrack("one", ["one", "two"]);
    });
    await act(async () => {
      player.setSleepTimer(1);
    });
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(player.sleepDeadline).toBeNull();
    expect(player.sleepSeconds).toBe(0);
    expect(player.audioRef.current?.pause).toHaveBeenCalled();
    await act(async () => {
      player.audioEvents.onEnded();
    });
    expect(player.currentId).toBe("one");
    expect(play).toHaveBeenCalledTimes(1);
  });
  it("updates progress without rerendering the library/controller", async () => {
    await act(async () => {
      await player.startTrack("one", ["one", "two"]);
    });
    const before = renders;
    await act(async () => {
      const audio = player.audioRef.current!;
      audio.currentTime = 4;
      audio.dispatchEvent(new Event("timeupdate"));
    });
    expect(container.querySelector("output")?.textContent).toBe("4");
    expect(renders).toBe(before);
  });

  it("counts actual playback once across buffering and pause/resume", async () => {
    await act(async () => {
      await player.startTrack("one");
    });
    await act(async () => {
      player.audioEvents.onPlaying();
      player.audioEvents.onPlaying();
      player.togglePlayback();
      player.togglePlayback();
      player.audioEvents.onPlaying();
    });
    expect(storage.recordPlay).toHaveBeenCalledTimes(1);
    expect(onRecord).toHaveBeenCalledWith([{ id: "one", playCount: 1 }]);
  });

  it("ignores an old file read that finishes after selecting another track", async () => {
    let resolveFirst!: (blob: Blob) => void;
    vi.mocked(storage.blob).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );
    let first!: Promise<void>;
    await act(async () => {
      first = player.startTrack("one");
      await player.startTrack("two");
    });
    await act(async () => {
      resolveFirst(new Blob(["first"]));
      await first;
    });
    expect(player.currentId).toBe("two");
    expect(player.audioRef.current?.dataset.trackId).toBe("two");
    expect(play).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("ignores a pending read when its track was deleted", async () => {
    let resolveBlob!: (blob: Blob) => void;
    vi.mocked(storage.blob).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveBlob = resolve;
        }),
    );
    let pending!: Promise<void>;
    await act(async () => {
      pending = player.startTrack("one");
    });
    await act(async () => {
      tracksRef.current = [song("two")];
      player.removeFromQueue("one");
      resolveBlob(new Blob(["deleted"]));
      await pending;
    });
    expect(play).not.toHaveBeenCalled();
    expect(player.currentId).toBeUndefined();
  });

  it("keeps A–B repetitions in the same listening session and clears on track change", async () => {
    await act(async () => {
      await player.startTrack("one");
    });
    await act(async () => {
      player.audioEvents.onPlaying();
      player.applySegmentLoop(2, 4);
    });
    expect(player.segmentLoop).toEqual({ trackId: "one", start: 2, end: 4 });
    await act(async () => {
      player.audioEvents.onEnded();
      player.audioEvents.onPlaying();
    });
    expect(player.audioRef.current?.currentTime).toBe(2);
    expect(storage.recordPlay).toHaveBeenCalledTimes(1);
    await act(async () => {
      await player.startTrack("two");
    });
    expect(player.segmentLoop).toBeNull();
  });

  it("starts a new listening session when repeating the whole track", async () => {
    await act(async () => {
      await player.startTrack("one", ["one", "two"]);
    });
    await act(async () => {
      player.audioEvents.onPlaying();
      player.setRepeat(2);
    });
    await act(async () => {
      player.audioEvents.onEnded();
      player.audioEvents.onPlaying();
    });
    expect(storage.recordPlay).toHaveBeenCalledTimes(2);
    expect(player.currentId).toBe("one");
  });

  it("releases local object URLs on switch and deletion", async () => {
    await act(async () => {
      await player.startTrack("one");
    });
    await act(async () => {
      await player.startTrack("two");
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:first");
    await act(async () => {
      player.removeFromQueue("two");
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:second");
    expect(player.currentId).toBeUndefined();
    expect(player.audioRef.current?.getAttribute("src")).toBeNull();
  });
});

function addVideo() {
  tracksRef.current.push({ ...song("video"), source: "youtube", url: "https://www.youtube.com/watch?v=M7lc1UVf-VE" });
}

it("reorders and persists the queue without restarting playback, then follows the new order", async () => {
  tracksRef.current.push(song("three"));
  await act(async () => player.startTrack("one", ["one", "two", "three"]));
  player.audioRef.current!.currentTime = 4;
  await act(async () => player.audioEvents.onPlay());
  const calls = play.mock.calls.length;
  await act(async () => player.moveQueuedTrack("two", "one", false));
  expect(player.queue).toEqual(["two", "one", "three"]);
  expect(readPlaybackSession()?.queue).toEqual(["two", "one", "three"]);
  expect(player.currentId).toBe("one");
  expect(player.playing).toBe(true);
  expect(player.audioRef.current!.currentTime).toBe(4);
  expect(play).toHaveBeenCalledTimes(calls);
  await act(async () => { player.moveQueuedTrack("missing", "one", false); player.moveQueuedTrack("one", "one", true); });
  expect(player.queue).toEqual(["two", "one", "three"]);
  await act(async () => player.next());
  expect(player.currentId).toBe("three");
});
function videoAPI() {
  let time = 0;
  return {
    loadVideoById: vi.fn(), cueVideoById: vi.fn(), getVideoData: () => ({video_id: "M7lc1UVf-VE"}),
    playVideo: vi.fn(), pauseVideo: vi.fn(),
    seekTo: vi.fn((value: number) => { time = value; }),
    getCurrentTime: () => time,
    getDuration: () => 90,
    getPlayerState: () => 1,
    setVolume: vi.fn(), mute: vi.fn(), unMute: vi.fn(),
    setPlaybackRate: vi.fn(), getPlaybackRate: () => 1.5,
    getAvailablePlaybackRates: () => [0.5, 1, 1.5, 2],
    destroy: vi.fn(),
  };
}
it("plays a separate channel queue through the shared transport without writing library history", async () => {
  const first = channelVideoTrack({ id: "M7lc1UVf-VE", title: "Channel one", artist: "Channel", publishedAt: "2026-12-12" });
  const second = channelVideoTrack({ id: "aqz-KE-bpKQ", title: "Channel two", artist: "Channel", publishedAt: "2026-12-11" });
  tracksRef.current.push(first, second);
  shouldRecord = track => !isChannelTrack(track);
  await act(async () => root.render(<Harness />));
  await act(async () => player.startTrack(first.id, [first.id, second.id]));
  const media = player.youtube!.media;
  const api = videoAPI();
  await act(async () => { media.attach(api); media.changeState(1); });
  expect(player.playing).toBe(true);
  expect(storage.recordPlay).not.toHaveBeenCalled();
  expect(onRecord).not.toHaveBeenCalled();
  await act(async () => player.togglePlayback());
  expect(api.pauseVideo).toHaveBeenCalled();
  await act(async () => player.next());
  expect(player.currentId).toBe(second.id);
  expect(player.queue).toEqual([first.id, second.id]);
  await act(async () => player.next());
  expect(player.currentId).toBe(first.id);
  // Returning to music replaces the queue and resumes normal history writes.
  await act(async () => player.startTrack("one", ["one", "two"]));
  await act(async () => player.audioEvents.onPlaying());
  expect(player.queue).toEqual(["one", "two"]);
  expect(storage.recordPlay).toHaveBeenCalledExactlyOnceWith("one");
});
it("uses actual video playback to count a session and controls the iframe transport", async () => {
  addVideo();
  await act(async () => player.startTrack("video", ["video", "one"]));
  const media = player.youtube!.media;
  const api = videoAPI();
  expect(player.audioRef.current!.getAttribute("src")).toBeNull();
  expect(storage.blob).not.toHaveBeenCalled();
  expect(storage.recordPlay).not.toHaveBeenCalled();
  await act(async () => media.attach(api));
  expect(player.duration).toBe(90);
  expect(onDuration).toHaveBeenCalledWith("video", 90);
  await act(async () => { media.changeState(1); media.changeState(1); });
  expect(player.playing).toBe(true);
  expect(storage.recordPlay).toHaveBeenCalledOnce();
  expect(storage.recordPlay).toHaveBeenCalledWith("video");
  await act(async () => player.togglePlayback());
  expect(api.pauseVideo).toHaveBeenCalled();
  await act(async () => { media.changeState(2); player.seekTo(18); });
  expect(api.seekTo).toHaveBeenLastCalledWith(18, true);
  await act(async () => { player.setVolume(0.4); player.setMuted(true); player.setPlaybackRate(1.4); });
  expect(api.setVolume).toHaveBeenLastCalledWith(40);
  expect(api.mute).toHaveBeenCalled();
  expect(api.setPlaybackRate).toHaveBeenLastCalledWith(1.5);
  expect(player.playbackRate).toBe(1.5);
  await act(async () => player.togglePlayback());
  expect(api.playVideo).toHaveBeenCalledTimes(2);
});
it("advances from video to native audio and ignores late iframe events", async () => {
  addVideo();
  await act(async () => player.startTrack("video", ["video", "one"]));
  const media = player.youtube!.media;
  const api = videoAPI();
  await act(async () => { media.attach(api); media.changeState(1); });
  await act(async () => { api.seekTo(90); media.changeState(0); });
  expect(player.currentId).toBe("one");
  expect(player.youtube).toBeUndefined();
  expect(play).toHaveBeenCalledOnce();
  await act(async () => media.changeState(1));
  expect(player.playing).toBe(false);
  expect(storage.recordPlay).toHaveBeenCalledOnce();
});

it.each([0, 1, 2] as const)("applies repeat mode %s only after a channel video confirms completion", async repeat => {
  const first = channelVideoTrack({ id: "u9tWCPWq32Y", title: "Short", artist: "Channel", publishedAt: "2026-12-12" });
  const second = channelVideoTrack({ id: "M7lc1UVf-VE", title: "Next video", artist: "Channel", publishedAt: "2026-12-11" });
  tracksRef.current.push(first, second);
  shouldRecord = track => !isChannelTrack(track);
  await act(async () => root.render(<Harness />));
  await act(async () => player.startTrack(first.id, [first.id, second.id]));
  let time = 0;
  const api = { ...videoAPI(), getDuration: () => 76, getCurrentTime: () => time, seekTo: vi.fn((value: number) => { time = value; }) };
  const media = player.youtube!.media;
  await act(async () => { media.attach(api); media.changeState(1); player.setRepeat(repeat); });
  await act(async () => { time = 75.8; media.poll(); time = 0.1; media.poll(); });
  expect(player.currentId).toBe(first.id);
  await act(async () => { time = 76; media.changeState(0); });
  expect(player.currentId).toBe(repeat === 2 ? first.id : second.id);
  expect(player.queue).toEqual([first.id, second.id]);
  if (repeat === 2) {
    expect(api.seekTo).toHaveBeenLastCalledWith(0, true);
    await act(async () => media.changeState(1));
    expect(media.ended).toBe(false);
    expect(player.playing).toBe(true);
  }
  expect(storage.recordPlay).not.toHaveBeenCalled();
});

it.each([0, 1, 2] as const)("handles a confirmed Shorts automatic replay with repeat mode %s", async repeat => {
  let clock = 0;
  const timer = vi.spyOn(performance, "now").mockImplementation(() => clock);
  try {
    const first = channelVideoTrack({ id: "ZsgGhuawWC8", title: "Reported short", artist: "Channel", publishedAt: "2026-12-13" });
    const second = channelVideoTrack({ id: "M7lc1UVf-VE", title: "Next", artist: "Channel", publishedAt: "2026-12-12" });
    tracksRef.current.push(first, second);
    await act(async () => root.render(<Harness />));
    await act(async () => player.startTrack(first.id, [first.id, second.id]));
    let time = 0, state = 3, reportedDuration = 80;
    const api = { ...videoAPI(), getVideoData: () => ({ video_id: "ZsgGhuawWC8" }),
      getDuration: () => reportedDuration, getCurrentTime: () => time, getPlayerState: () => state,
      seekTo: vi.fn((value: number) => { time = value; }) };
    const media = player.youtube!.media;
    await act(async () => {
      media.attach(api);
      expect(player.youtube!.media.duration).toBe(80);
      reportedDuration = 79.101; state = 1;
      media.changeState(1); player.setRepeat(repeat);
    });
    expect(player.duration).toBe(79.101);
    const sample = async (value: number, nextState = 1) => act(async () => {
      clock += 250; time = value; state = nextState;
      reportedDuration = nextState === 3 ? 80 : 79.101;
      media.changeState(nextState);
    });
    for (let value = 76; value <= 79; value += 0.25) {
      await sample(value);
      expect(player.currentId).toBe(first.id);
    }
    await sample(0, 3);
    await sample(0.1);
    expect(player.currentId).toBe(first.id);
    await sample(0.35);
    expect(player.currentId).toBe(repeat === 2 ? first.id : second.id);
    expect(player.queue).toEqual([first.id, second.id]);
    if (repeat === 2) expect(api.seekTo).toHaveBeenLastCalledWith(0, true);
    else {
      await sample(0.6);
      expect(player.currentId).toBe(second.id);
    }
  } finally { timer.mockRestore(); }
});

it("advances once after the reported Short ends at 79.101 while metadata stays at 80 seconds", async () => {
  addVideo();
  await act(async () => player.startTrack("video", ["video", "one", "two"]));
  let time = 0, state = 1;
  const api = { ...videoAPI(), getDuration: () => 80, getCurrentTime: () => time, getPlayerState: () => state };
  const media = player.youtube!.media;
  await act(async () => { media.attach(api); media.changeState(1); });
  await act(async () => { time = 79.101; media.poll(); media.changeState(0); });
  expect(player.currentId).toBe("video");
  await act(async () => { state = 0; media.changeState(0); });
  expect(player.currentId).toBe("one");
  await act(async () => { media.changeState(0); media.changeState(1); });
  expect(player.currentId).toBe("one");
  expect(play).toHaveBeenCalledOnce();
});

it("keeps an A–B video loop instead of advancing on confirmed full-video completion", async () => {
  addVideo();
  await act(async () => player.startTrack("video", ["video", "one"]));
  let time = 0;
  const api = { ...videoAPI(), getDuration: () => 76, getCurrentTime: () => time, seekTo: vi.fn((value: number) => { time = value; }) };
  const media = player.youtube!.media;
  await act(async () => { media.attach(api); media.changeState(1); });
  await act(async () => { player.applySegmentLoop(10, 76); media.poll(); });
  await act(async () => { time = 75.8; media.poll(); time = 76; media.changeState(0); });
  expect(player.currentId).toBe("video");
  expect(player.segmentLoop).toEqual({ trackId: "video", start: 10, end: 76 });
  expect(api.seekTo).toHaveBeenLastCalledWith(10, true);
  expect(media.currentTime).toBe(10);
  await act(async () => media.changeState(1));
  expect(player.playing).toBe(true);
  expect(storage.recordPlay).toHaveBeenCalledOnce();
});
it("repeats whole videos as new sessions and stops a removed video", async () => {
  addVideo();
  await act(async () => player.startTrack("video", ["video", "one"]));
  const media = player.youtube!.media;
  const api = videoAPI();
  await act(async () => { media.attach(api); media.changeState(1); player.setRepeat(2); });
  await act(async () => { api.seekTo(90); media.changeState(0); });
  expect(api.seekTo).toHaveBeenLastCalledWith(0, true);
  await act(async () => media.changeState(1));
  expect(storage.recordPlay).toHaveBeenCalledTimes(2);
  await act(async () => player.removeFromQueue("video"));
  expect(player.youtube).toBeUndefined();
  expect(player.currentId).toBeUndefined();
  expect(player.playing).toBe(false);
  expect(api.pauseVideo).toHaveBeenCalled();
});
it("stops videos when the sleep timer expires and reports iframe failures", async () => {
  vi.useFakeTimers();
  addVideo();
  await act(async () => player.startTrack("video", ["video", "one"]));
  const media = player.youtube!.media;
  const api = videoAPI();
  await act(async () => { media.attach(api); media.changeState(1); player.setSleepTimer(1); });
  await act(async () => vi.advanceTimersByTime(60000));
  expect(api.pauseVideo).toHaveBeenCalled();
  expect(player.playing).toBe(false);
  await act(async () => media.changeState(0));
  expect(player.currentId).toBe("video");
  await act(async () => media.fail("이 영상은 외부 재생이 허용되지 않아요."));
  expect(notify).toHaveBeenLastCalledWith("이 영상은 외부 재생이 허용되지 않아요.");
});
it("does not let queued native events or a slow native file read override video playback", async () => {
  addVideo();
  let resolveBlob!: (blob: Blob) => void;
  vi.mocked(storage.blob).mockImplementationOnce(() => new Promise((resolve) => { resolveBlob = resolve; }));
  let pending!: Promise<void>;
  await act(async () => { pending = player.startTrack("one"); });
  await act(async () => player.startTrack("video", ["video", "one"]));
  const media = player.youtube!.media;
  await act(async () => { media.attach(videoAPI()); media.changeState(1); });
  await act(async () => {
    player.audioEvents.onPause();
    player.audioEvents.onEnded();
    resolveBlob(new Blob(["late"]));
    await pending;
  });
  expect(player.currentId).toBe("video");
  expect(player.playing).toBe(true);
  expect(play).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

it("updates video progress without rerendering the library/controller", async () => {
  addVideo();
  await act(async () => player.startTrack("video", ["video", "one"]));
  const media = player.youtube!.media;
  const api = videoAPI();
  await act(async () => media.attach(api));
  const before = renders;
  await act(async () => { api.seekTo(22); media.poll(); });
  expect(container.querySelector("output")?.textContent).toBe("22");
  expect(renders).toBe(before);
});

it("skips hidden songs in automatic queues while keeping an explicitly started hidden song playable", async () => {
  tracksRef.current = [song("one"), {...song("two"), hidden: true}, song("three")];
  await act(async () => player.startTrack("one", ["one", "two", "three"]));
  await act(async () => player.audioEvents.onEnded());
  expect(player.currentId).toBe("three");
  await act(async () => player.startTrack("two", ["one", "two", "three"]));
  expect(player.currentId).toBe("two");
  await act(async () => player.audioEvents.onEnded());
  expect(player.currentId).toBe("three");
});

const bookmark = (overrides: Partial<PlaybackSession> = {}): PlaybackSession => ({
  version: 1, currentId: "one", queue: ["one", "two", "missing"], position: 5.5,
  volume: 0.3, muted: true, playbackRate: 1.25, shuffle: true, repeat: 2,
  counted: true, ended: false, ...overrides,
});
async function reloadWithBookmark(saved: PlaybackSession, isReady = true, strict = false) {
  await act(async () => root.unmount());
  localStorage.setItem(PLAYBACK_SESSION_KEY, JSON.stringify(saved));
  ready = isReady;
  root = createRoot(container);
  await act(async () => root.render(strict ? <StrictMode><Harness /></StrictMode> : <Harness />));
  configureAudio();
}
it("remembers channel and library speeds independently, including a library copy of the same YouTube video", async () => {
  addVideo();
  const channel = channelVideoTrack({ id: "M7lc1UVf-VE", title: "Channel video", artist: "Channel", publishedAt: "2026-12-12" });
  tracksRef.current.push(channel);
  await act(async () => player.startTrack("one"));
  await act(async () => player.setPlaybackRate(1.25));
  expect(player.audioRef.current!.playbackRate).toBe(1.25);

  await act(async () => player.startTrack(channel.id));
  expect(player.playbackRate).toBe(1);
  await act(async () => player.setPlaybackRate(1.75));
  expect(player.youtube!.media.playbackRate).toBe(1.75);

  await act(async () => player.startTrack("video"));
  expect(player.youtube!.media.playbackRate).toBe(1.25);
  const api = videoAPI();
  await act(async () => player.youtube!.media.attach(api));
  expect(player.playbackRate).toBe(1);
  expect(readPlaybackSession()).toMatchObject({ playbackRate: 1.25, channelPlaybackRate: 1.75 });
  await act(async () => player.startTrack("one"));
  expect(player.audioRef.current!.playbackRate).toBe(1.25);

  await act(async () => player.startTrack("video"));
  await act(async () => {
    player.youtube!.media.attach(api);
    // A speed changed in the YouTube player is also a library preference.
    player.youtube!.media.changeRate();
  });
  expect(readPlaybackSession()).toMatchObject({ playbackRate: 1.5, channelPlaybackRate: 1.75 });
  await act(async () => player.startTrack(channel.id));
  const saved = readPlaybackSession()!;
  await reloadWithBookmark(saved);
  expect(player.currentId).toBe(channel.id);
  expect(player.playbackRate).toBe(1.75);
  await act(async () => player.startTrack("one"));
  expect(player.audioRef.current!.playbackRate).toBe(1.5);
});
it("waits for the library before restoring the track, queue, position and settings without autoplay", async () => {
  await reloadWithBookmark(bookmark(), false);
  expect(player.currentId).toBeUndefined();
  expect(readPlaybackSession()?.position).toBe(5.5);
  await act(async () => { ready = true; root.render(<Harness />); });
  await act(async () => player.audioEvents.onLoadedMetadata());
  expect(player.currentId).toBe("one");
  expect(player.queue).toEqual(["one", "two"]);
  expect(player.audioRef.current!.currentTime).toBe(5.5);
  expect(player.volume).toBe(0.3);
  expect(player.muted).toBe(true);
  expect(player.playbackRate).toBe(1.25);
  expect(player.shuffle).toBe(true);
  expect(player.repeat).toBe(2);
  expect(player.playing).toBe(false);
  expect(play).not.toHaveBeenCalled();
  await act(async () => { player.togglePlayback(); player.audioEvents.onPlaying(); });
  expect(play).toHaveBeenCalledOnce();
  expect(storage.recordPlay).not.toHaveBeenCalled();
});
it("saves the latest seek and page-exit position without rerendering the controller on clock ticks", async () => {
  await act(async () => player.startTrack("one", ["one", "two"]));
  await act(async () => { player.audioRef.current!.currentTime = 4; player.audioEvents.onSeeked(); });
  expect(readPlaybackSession()?.position).toBe(4);
  const before = renders;
  await act(async () => { player.audioRef.current!.currentTime = 6; window.dispatchEvent(new Event("pagehide")); });
  expect(readPlaybackSession()).toMatchObject({currentId: "one", position: 6, queue: ["one", "two"]});
  expect(renders).toBe(before);
});
it("restores a YouTube segment paused and resumes at its saved relative position", async () => {
  tracksRef.current.push({...song("video"), source: "youtube", url: "https://youtu.be/M7lc1UVf-VE", youtubeStart: 30, youtubeEnd: 90, duration: 60});
  await reloadWithBookmark(bookmark({currentId: "video", queue: ["video", "one"], position: 17}));
  const media = player.youtube!.media;
  const api = videoAPI();
  await act(async () => media.attach(api));
  expect(media.currentTime).toBe(17);
  expect(player.playing).toBe(false);
  expect(api.playVideo).not.toHaveBeenCalled();
  expect(api.seekTo).not.toHaveBeenCalled();
  await act(async () => player.togglePlayback());
  expect(api.seekTo).toHaveBeenLastCalledWith(47, true);
  expect(api.playVideo).toHaveBeenCalledOnce();
});
it("does not restore deleted tracks and restarts a completed track from the beginning", async () => {
  await reloadWithBookmark(bookmark({currentId: "deleted"}));
  expect(player.currentId).toBeUndefined();
  expect(player.queue).toEqual(["one", "two"]);
  await reloadWithBookmark(bookmark({ended: true, position: 12}));
  await act(async () => player.audioEvents.onLoadedMetadata());
  expect(player.audioRef.current!.currentTime).toBe(0);
  await act(async () => { player.togglePlayback(); player.audioEvents.onPlaying(); });
  expect(storage.recordPlay).toHaveBeenCalledOnce();
});
it("restores successfully through StrictMode's mount-cleanup-mount cycle", async () => {
  await reloadWithBookmark(bookmark(), true, true);
  await act(async () => player.audioEvents.onLoadedMetadata());
  expect(player.currentId).toBe("one");
  expect(player.audioRef.current!.currentTime).toBe(5.5);
  expect(player.playing).toBe(false);
  expect(play).not.toHaveBeenCalled();
});

it("replaces and cancels sleep deadlines without pausing at an earlier deadline", async () => {
  vi.useFakeTimers();
  await act(async () => player.startTrack("one", ["one", "two"]));
  await act(async () => player.setSleepTimer(1));
  await act(async () => vi.advanceTimersByTime(30_000));
  await act(async () => player.setSleepTimer(2));
  vi.mocked(player.audioRef.current!.pause).mockClear();
  await act(async () => vi.advanceTimersByTime(30_000));
  expect(player.sleepSeconds).toBe(90);
  expect(player.audioRef.current!.pause).not.toHaveBeenCalled();
  await act(async () => player.setSleepTimer(null));
  await act(async () => vi.advanceTimersByTime(120_000));
  expect(player.sleepDeadline).toBeNull();
  expect(player.sleepSeconds).toBe(0);
  expect(player.audioRef.current!.pause).not.toHaveBeenCalled();
});

it("advances normally when a segment loop is cleared just before the ended event", async () => {
  await act(async () => player.startTrack("one", ["one", "two"]));
  await act(async () => player.applySegmentLoop(2, 4));
  await act(async () => {
    player.clearSegmentLoop();
    player.audioEvents.onEnded();
  });
  expect(player.segmentLoop).toBeNull();
  expect(player.currentId).toBe("two");
});

it("checkpoints the active video and latest preferences before unmounting", async () => {
  tracksRef.current.push({ ...song("video"), source: "youtube", url: "https://youtu.be/M7lc1UVf-VE" });
  await act(async () => player.startTrack("one", ["one", "video"]));
  await act(async () => player.startTrack("video"));
  await act(async () => {
    player.setVolume(0.2);
    player.setMuted(true);
    player.setPlaybackRate(1.5);
  });
  player.youtube!.media.currentTime = 7;
  await act(async () => { root.unmount(); unmounted = true; });
  expect(readPlaybackSession()).toMatchObject({
    currentId: "video", position: 7, queue: ["one", "video"],
    volume: 0.2, muted: true, playbackRate: 1.5,
  });
});

it("moves between saved markers while keeping pause state, clearing loops and checkpointing positions", async () => {
  tracksRef.current[0] = { ...song("one"), markers: [{ id: "a", time: 1 }, { id: "b", title: "Part", time: 8 }] };
  await act(async () => player.startTrack("one"));
  await act(async () => { player.audioRef.current!.pause(); player.applySegmentLoop(2, 4); });
  play.mockClear();
  await act(async () => player.moveToMarker(1));
  expect(player.audioRef.current!.currentTime).toBe(8);
  expect(player.audioRef.current!.paused).toBe(true);
  expect(player.segmentLoop).toBeNull();
  expect(readPlaybackSession()?.position).toBe(8);
  expect(notify).toHaveBeenLastCalledWith("Part", 2000);
  await act(async () => player.moveToMarker(-1));
  expect(player.audioRef.current!.currentTime).toBe(1);
  expect(notify).toHaveBeenLastCalledWith("1번 마커", 2000);
  const notices = notify.mock.calls.length;
  await act(async () => player.moveToMarker(-1));
  expect(player.audioRef.current!.currentTime).toBe(1);
  expect(notify).toHaveBeenCalledTimes(notices);
  expect(play).not.toHaveBeenCalled();
  expect(storage.recordPlay).not.toHaveBeenCalled();
});
it("interprets markers in video segments relative to the segment start", async () => {
  tracksRef.current.push({ ...song("video"), source: "youtube", url: "https://youtu.be/M7lc1UVf-VE", youtubeStart: 30, youtubeEnd: 90, duration: 60, markers: [{ id: "a", time: 5 }, { id: "b", time: 20 }] });
  await act(async () => player.startTrack("video"));
  const api = videoAPI();
  await act(async () => player.youtube!.media.attach(api));
  await act(async () => player.moveToMarker(1));
  expect(api.seekTo).toHaveBeenLastCalledWith(35, true);
  expect(readPlaybackSession()).toMatchObject({ currentId: "video", position: 5 });
});

it("announces the latest marker name or chronological number for direct jumps, and ignores unavailable jumps", async () => {
  tracksRef.current[0] = { ...song("one"), markers: [{ id: "b", title: " ", time: 8 }, { id: "a", title: "Intro", time: 1 }] };
  await act(async () => player.startTrack("one"));
  notify.mockClear();
  await act(async () => player.seekToMarker(8));
  expect(notify).toHaveBeenLastCalledWith("2번 마커", 2000);
  tracksRef.current[0].markers![0].title = "Renamed";
  await act(async () => player.seekToMarker(8));
  expect(notify).toHaveBeenLastCalledWith("Renamed", 2000);
  await act(async () => player.seekToMarker(8));
  expect(notify).toHaveBeenCalledTimes(3);
  await act(async () => {
    player.seekToMarker(NaN);
    player.seekToMarker(100);
    delete player.audioRef.current!.dataset.trackId;
    player.seekToMarker(1);
  });
  expect(notify).toHaveBeenCalledTimes(3);
});

function blockedLocalFile(reason: "permission" | "unavailable" = "permission") {
  const file = {
    id: "one", folderId: "folder",
    directoryHandle: {kind: "directory" as const, name: "음악", requestPermission: vi.fn().mockResolvedValue("granted"), queryPermission: vi.fn(), getDirectoryHandle: vi.fn(), getFileHandle: vi.fn(), isSameEntry: vi.fn(), async *values() {}},
    fileHandle: {kind: "file" as const, name: "노래.mp3", getFile: vi.fn(), queryPermission: vi.fn()},
  };
  return new LocalFileAccessError(file, reason);
}
it("requests permission only on an explicit action and retries the requested song without reselection", async () => {
  const error = blockedLocalFile();
  vi.mocked(storage.blob).mockRejectedValueOnce(error);
  await act(async () => player.startTrack("one", ["two", "one"]));
  expect(player.localFileAccess).toMatchObject({error, trackId: "one"});
  expect(error.file.directoryHandle.requestPermission).not.toHaveBeenCalled();
  expect(play).not.toHaveBeenCalled();
  await act(async () => {
    const pending = player.grantLocalFileAccess();
    expect(error.file.directoryHandle.requestPermission).toHaveBeenCalledWith({mode: "read"});
    await pending;
  });
  expect(player.localFileAccess).toBeUndefined();
  expect(player.currentId).toBe("one");
  expect(player.queue).toEqual(["two", "one"]);
  expect(storage.blob).toHaveBeenCalledTimes(2);
  expect(play).toHaveBeenCalledOnce();
});
it("keeps permission denial retryable without changing the queue or reopening the original", async () => {
  const error = blockedLocalFile();
  vi.mocked(error.file.directoryHandle.requestPermission).mockResolvedValueOnce("denied");
  vi.mocked(storage.blob).mockRejectedValueOnce(error);
  await act(async () => player.startTrack("one", ["two", "one"]));
  await act(async () => expect(await player.grantLocalFileAccess()).toContain("허용되지 않았어요"));
  expect(player.localFileAccess?.error.reason).toBe("permission");
  expect(player.queue).toEqual(["two", "one"]);
  expect(storage.blob).toHaveBeenCalledOnce();
  await act(async () => player.grantLocalFileAccess());
  expect(player.currentId).toBe("one");
});
it("shows reconnection only when the original remains unavailable after permission is granted", async () => {
  const error = blockedLocalFile();
  vi.mocked(storage.blob).mockRejectedValueOnce(error).mockRejectedValueOnce(blockedLocalFile("unavailable"));
  await act(async () => player.startTrack("one"));
  await act(async () => player.grantLocalFileAccess());
  expect(player.localFileAccess?.error.reason).toBe("unavailable");
  expect(play).not.toHaveBeenCalled();
});
it("does not restart an old song when another song starts during the permission request", async () => {
  const error = blockedLocalFile();
  let grant!: (permission: PermissionState) => void;
  vi.mocked(error.file.directoryHandle.requestPermission).mockReturnValue(new Promise(resolve => {grant = resolve;}));
  vi.mocked(storage.blob).mockRejectedValueOnce(error);
  await act(async () => player.startTrack("one"));
  let pending!: Promise<string | undefined>;
  await act(async () => {pending = player.grantLocalFileAccess();});
  await act(async () => player.startTrack("two"));
  await act(async () => {grant("granted"); await pending;});
  expect(player.currentId).toBe("two");
  expect(storage.blob).toHaveBeenCalledTimes(2);
});
it("cancels pending permission playback when the user dismisses the access dialog", async () => {
  const error = blockedLocalFile();
  let grant!: (permission: PermissionState) => void;
  vi.mocked(error.file.directoryHandle.requestPermission).mockReturnValue(new Promise(resolve => {grant = resolve;}));
  vi.mocked(storage.blob).mockRejectedValueOnce(error);
  await act(async () => player.startTrack("one"));
  let pending!: Promise<string | undefined>;
  await act(async () => {pending = player.grantLocalFileAccess();});
  await act(async () => player.dismissLocalFileAccess());
  await act(async () => {grant("granted");await pending;});
  expect(player.localFileAccess).toBeUndefined();
  expect(play).not.toHaveBeenCalled();
});

function configureLongTracks(duration = 600) {
  tracksRef.current[0].duration = duration;
  const audio = player.audioRef.current!;
  Object.defineProperty(audio, "duration", {
    configurable: true,
    get: () => tracksRef.current.find(track => track.id === audio.dataset.trackId)?.duration ?? 0,
  });
  audio.load = vi.fn(() => { audio.currentTime = 0; });
  return audio;
}

it("clears all saved positions without seeking or recreating the active position on pause or exit", async () => {
  const audio = configureLongTracks();
  tracksRef.current[1].duration = 1200;
  await act(async () => player.startTrack("one", ["one", "two"]));
  audio.currentTime = 123;
  await act(async () => player.startTrack("two"));
  audio.currentTime = 456;
  await act(async () => {
    player.audioEvents.onPlay();
    player.audioEvents.onPlaying();
    player.setVolume(0.4);
    player.setPlaybackRate(1.5);
  });
  expect(player.getSavedPositionCount()).toBe(2);
  const records = vi.mocked(storage.recordPlay).mock.calls.length;
  expect(player.clearPlaybackPositions()).toBe(2);
  expect(audio.currentTime).toBe(456);
  expect(player.playing).toBe(true);
  expect(player.getSavedPositionCount()).toBe(0);
  expect(readPlaybackSession()).toMatchObject({ currentId: "two", queue: ["one", "two"], position: 0, volume: 0.4, playbackRate: 1.5 });
  await act(async () => {
    player.audioEvents.onTimeUpdate();
    player.audioEvents.onPause();
    window.dispatchEvent(new Event("pagehide"));
  });
  expect(readTrackProgress().size).toBe(0);
  expect(readPlaybackSession()?.position).toBe(0);
  expect(storage.recordPlay).toHaveBeenCalledTimes(records);
  // A late pause event from the old audio must not restore its deleted entry.
  const pause = audio.pause;
  audio.pause = () => { pause(); player.audioEvents.onPause(); };
  await act(async () => player.startTrack("one"));
  expect(audio.currentTime).toBe(0);
  expect(readTrackProgress().has("two")).toBe(false);
  await act(async () => player.startTrack("two"));
  expect(audio.currentTime).toBe(0);
});

it("starts remembering again after an explicit resume without counting another play", async () => {
  const audio = configureLongTracks();
  await act(async () => player.startTrack("one"));
  audio.currentTime = 222;
  await act(async () => player.audioEvents.onPlaying());
  player.clearPlaybackPositions();
  await act(async () => { audio.pause(); player.audioEvents.onPause(); });
  expect(readPlaybackSession()?.position).toBe(0);
  await act(async () => player.togglePlayback());
  await act(async () => player.audioEvents.onPlaying());
  expect(readTrackProgress().get("one")).toBe(222);
  expect(readPlaybackSession()?.position).toBe(222);
  expect(storage.recordPlay).toHaveBeenCalledOnce();
});

it("preserves stored and in-memory positions when cleanup fails", async () => {
  const audio = configureLongTracks();
  await act(async () => player.startTrack("one"));
  audio.currentTime = 123;
  await act(async () => player.audioEvents.onPause());
  const originalStorage = localStorage;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => originalStorage.getItem(key),
    setItem: (key: string, value: string) => originalStorage.setItem(key, value),
    removeItem: () => { throw new DOMException("Blocked", "SecurityError"); },
  });
  expect(() => player.clearPlaybackPositions()).toThrow();
  expect(player.getSavedPositionCount()).toBe(1);
  expect(readTrackProgress().get("one")).toBe(123);
  expect(readPlaybackSession()?.position).toBe(123);
  vi.unstubAllGlobals();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

it("clears a channel video's saved position while keeping its media clock and queue", async () => {
  const track = channelVideoTrack({ id: "M7lc1UVf-VE", title: "Long video", artist: "Channel", publishedAt: "2026-12-12" });
  tracksRef.current.push(track);
  await act(async () => player.startTrack(track.id, [track.id]));
  const media = player.youtube!.media;
  await act(async () => { media.attach({ ...videoAPI(), getDuration: () => 1200 }); media.changeState(1); });
  await act(async () => { media.currentTime = 321; media.pause(); media.changeState(2); });
  expect(player.getSavedPositionCount()).toBe(1);
  player.clearPlaybackPositions();
  await act(async () => window.dispatchEvent(new Event("pagehide")));
  expect(media.currentTime).toBe(321);
  expect(player.queue).toEqual([track.id]);
  expect(readPlaybackSession()?.position).toBe(0);
  expect(readTrackProgress().size).toBe(0);
});

it("remembers each long track when switching away, including the ten-minute boundary", async () => {
  const audio = configureLongTracks();
  tracksRef.current[1] = {...song("two"), duration: 1200, source: "url", url: "https://example.com/long.mp3"};
  await act(async () => player.startTrack("one"));
  audio.currentTime = 123;
  // Switching saves the exact position even without a timeupdate or pause event.
  await act(async () => player.startTrack("two"));
  expect(readTrackProgress().get("one")).toBe(123);
  audio.currentTime = 456;
  await act(async () => player.startTrack("one"));
  expect(audio.currentTime).toBe(123);
  expect(play).toHaveBeenCalledTimes(3);
  await act(async () => player.startTrack("two"));
  expect(audio.currentTime).toBe(456);
});

it("starts tracks under ten minutes at zero when selected again", async () => {
  const audio = configureLongTracks(599.9);
  await act(async () => player.startTrack("one"));
  audio.currentTime = 123;
  await act(async () => player.startTrack("two"));
  await act(async () => player.startTrack("one"));
  expect(audio.currentTime).toBe(0);
  expect(readTrackProgress().has("one")).toBe(false);
});

it("keeps long-track progress across reloads after another song became the current session", async () => {
  const audio = configureLongTracks();
  await act(async () => player.startTrack("one"));
  audio.currentTime = 234;
  await act(async () => player.startTrack("two"));
  const saved = readPlaybackSession()!;
  expect(saved.currentId).toBe("two");
  await reloadWithBookmark(saved);
  const restoredAudio = configureLongTracks();
  await act(async () => player.startTrack("one"));
  expect(restoredAudio.currentTime).toBe(234);
  expect(play).toHaveBeenCalledOnce();
});

it("waits for metadata before resuming and does not replace the saved position with zero while loading", async () => {
  const audio = configureLongTracks();
  await act(async () => player.startTrack("one"));
  audio.currentTime = 234;
  await act(async () => player.startTrack("two"));
  Object.defineProperty(audio, "readyState", {configurable: true, value: 0});
  await act(async () => player.startTrack("one"));
  expect(audio.currentTime).toBe(0);
  await act(async () => player.audioEvents.onPlaying());
  expect(readTrackProgress().get("one")).toBe(234);
  Object.defineProperty(audio, "readyState", {configurable: true, value: 4});
  await act(async () => player.audioEvents.onLoadedMetadata());
  expect(audio.currentTime).toBe(234);
});

it.each([599, 600])("uses the actual duration of %s seconds when a saved track's length is initially unknown", async (duration) => {
  tracksRef.current[0].duration = 0;
  localStorage.setItem(TRACK_PROGRESS_KEY, JSON.stringify({one: 234}));
  await reloadWithBookmark(bookmark({currentId: "two", position: 0}));
  const audio = configureLongTracks(0);
  Object.defineProperties(audio, {
    duration: {configurable: true, value: duration},
    readyState: {configurable: true, value: 0},
  });
  await act(async () => player.startTrack("one"));
  Object.defineProperty(audio, "readyState", {configurable: true, value: 4});
  await act(async () => player.audioEvents.onLoadedMetadata());
  expect(audio.currentTime).toBe(duration >= 600 ? 234 : 0);
});

it("clears completed tracks and remembers an intentional seek back to the beginning", async () => {
  const audio = configureLongTracks();
  await act(async () => player.startTrack("one", ["one", "two"]));
  await act(async () => player.seekTo(234));
  expect(readTrackProgress().get("one")).toBe(234);
  await act(async () => player.seekTo(0));
  expect(readTrackProgress().has("one")).toBe(false);
  await act(async () => player.seekTo(456));
  audio.currentTime = 600;
  Object.defineProperty(audio, "ended", {configurable: true, value: true});
  await act(async () => player.audioEvents.onEnded());
  expect(readTrackProgress().has("one")).toBe(false);
  Object.defineProperty(audio, "ended", {configurable: true, value: false});
  await act(async () => player.startTrack("one"));
  expect(audio.currentTime).toBe(0);
});

it("saves a paused long track on page exit and when the player unmounts", async () => {
  const audio = configureLongTracks();
  await act(async () => player.startTrack("one"));
  audio.currentTime = 123;
  await act(async () => player.audioEvents.onPause());
  expect(readTrackProgress().get("one")).toBe(123);
  audio.currentTime = 234;
  await act(async () => window.dispatchEvent(new Event("pagehide")));
  expect(readTrackProgress().get("one")).toBe(234);
  audio.currentTime = 345;
  await act(async () => { root.unmount(); unmounted = true; });
  expect(readTrackProgress().get("one")).toBe(345);
});

it("keeps the last checkpoint when unloaded audio temporarily reports zero", async () => {
  const audio = configureLongTracks();
  await act(async () => player.startTrack("one"));
  await act(async () => player.seekTo(234));
  // A media reload/error can reset currentTime before metadata is available.
  audio.currentTime = 0;
  Object.defineProperty(audio, "readyState", {configurable: true, value: 0});
  await act(async () => {
    player.audioEvents.onPause();
    window.dispatchEvent(new Event("pagehide"));
  });
  const saved = readPlaybackSession()!;
  expect(saved.position).toBe(234);
  expect(readTrackProgress().get("one")).toBe(234);
  await reloadWithBookmark(saved);
  const restoredAudio = configureLongTracks();
  await act(async () => player.audioEvents.onLoadedMetadata());
  expect(restoredAudio.currentTime).toBe(234);
});

it("checkpoints long tracks during playback without needing an exit event", async () => {
  vi.useFakeTimers();
  const audio = configureLongTracks();
  await act(async () => player.startTrack("one"));
  audio.currentTime = 234;
  await act(async () => {
    vi.advanceTimersByTime(1000);
    player.audioEvents.onTimeUpdate();
  });
  // Read persisted data before any pagehide, pause, or unmount cleanup.
  expect(readPlaybackSession()).toMatchObject({currentId: "one", position: 234});
  expect(readTrackProgress().get("one")).toBe(234);
  audio.currentTime = 235;
  await act(async () => {
    vi.advanceTimersByTime(1000);
    player.audioEvents.onTimeUpdate();
  });
  expect(readPlaybackSession()?.position).toBe(235);
  expect(readTrackProgress().get("one")).toBe(235);
});

it("resumes long YouTube segments automatically at a position relative to their start", async () => {
  tracksRef.current.push({...song("video"), source: "youtube", url: "https://youtu.be/M7lc1UVf-VE", youtubeStart: 30, youtubeEnd: 1230, duration: 1200});
  await act(async () => player.startTrack("video"));
  const api = {...videoAPI(), getDuration: () => 1800};
  await act(async () => { player.youtube!.media.attach(api); player.youtube!.media.changeState(1); });
  await act(async () => player.seekTo(321));
  await act(async () => player.startTrack("one"));
  expect(readTrackProgress().get("video")).toBe(321);
  await act(async () => player.startTrack("video"));
  const resumedApi = {...videoAPI(), getDuration: () => 1800};
  await act(async () => player.youtube!.media.attach(resumedApi, "M7lc1UVf-VE"));
  expect(resumedApi.loadVideoById).toHaveBeenCalledWith({videoId: "M7lc1UVf-VE", startSeconds: 351, endSeconds: 1230});
  expect(resumedApi.cueVideoById).not.toHaveBeenCalled();
});

it("treats a short YouTube excerpt of a long video as a short track", async () => {
  tracksRef.current.push({...song("video"), source: "youtube", url: "https://youtu.be/M7lc1UVf-VE", youtubeStart: 30, youtubeEnd: 90, duration: 60});
  await act(async () => player.startTrack("video"));
  await act(async () => player.youtube!.media.attach({...videoAPI(), getDuration: () => 1800}));
  await act(async () => player.seekTo(20));
  await act(async () => player.startTrack("one"));
  await act(async () => player.startTrack("video"));
  expect(player.youtube!.media.currentTime).toBe(0);
  expect(readTrackProgress().has("video")).toBe(false);
});
