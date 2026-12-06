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
  const position = useAudioPosition(player.getAudioElement);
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
  vi.stubGlobal("URL", {
    createObjectURL: vi
      .fn()
      .mockReturnValueOnce("blob:first")
      .mockReturnValue("blob:second"),
    revokeObjectURL: vi.fn(),
  });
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
