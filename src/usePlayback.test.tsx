// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayback, type Playback } from "./usePlayback";
import { useAudioPosition } from "./useAudioPosition";
import { storage } from "./storage";
import type { Track } from "./types";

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
    tracksRef,
    results: tracksRef.current,
    notify,
    onRecord,
    onDuration,
  });
  return (
    <>
      <audio ref={player.audioRef} {...player.audioEvents} />
      <Progress />
    </>
  );
}
beforeEach(async () => {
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
});
afterEach(async () => {
  if (!unmounted) await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("playback controller", () => {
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
function videoAPI() {
  let time = 0;
  return {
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
  await act(async () => { media.attach(videoAPI()); media.changeState(1); });
  await act(async () => media.changeState(0));
  expect(player.currentId).toBe("one");
  expect(player.youtube).toBeUndefined();
  expect(play).toHaveBeenCalledOnce();
  await act(async () => media.changeState(1));
  expect(player.playing).toBe(false);
  expect(storage.recordPlay).toHaveBeenCalledOnce();
});
it("repeats whole videos as new sessions and stops a removed video", async () => {
  addVideo();
  await act(async () => player.startTrack("video", ["video", "one"]));
  const media = player.youtube!.media;
  const api = videoAPI();
  await act(async () => { media.attach(api); media.changeState(1); player.setRepeat(2); });
  await act(async () => { media.changeState(0); });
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
