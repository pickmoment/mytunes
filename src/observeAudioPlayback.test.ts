// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { observeAudioPlayback } from "./observeAudioPlayback";

afterEach(() => vi.unstubAllGlobals());
it("keeps one frame loop across repeated events and refreshes paused seeks", () => {
  const frames = new Map<number, FrameRequestCallback>();
  let sequence = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++sequence, callback);
    return sequence;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  const audio = document.createElement("audio");
  let paused = false;
  Object.defineProperties(audio, { paused: { get: () => paused }, ended: { value: false } });
  const update = vi.fn();
  const stop = observeAudioPlayback(audio, update);
  expect(frames.size).toBe(1);
  audio.dispatchEvent(new Event("playing"));
  audio.dispatchEvent(new Event("timeupdate"));
  expect(frames.size).toBe(1);
  paused = true;
  audio.dispatchEvent(new Event("pause"));
  expect(frames.size).toBe(0);
  const count = update.mock.calls.length;
  audio.dispatchEvent(new Event("seeked"));
  expect(update).toHaveBeenCalledTimes(count + 1);
  stop();
  audio.dispatchEvent(new Event("seeked"));
  expect(update).toHaveBeenCalledTimes(count + 1);
});
it("ignores a queued frame delivered after cleanup", () => {
  let callback!: FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => { callback = next; return 1; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const audio = document.createElement("audio");
  Object.defineProperties(audio, { paused: { value: false }, ended: { value: false } });
  const update = vi.fn();
  const stop = observeAudioPlayback(audio, update);
  stop();
  callback(0);
  expect(update).toHaveBeenCalledOnce();
});
