// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PLAYBACK_SESSION_KEY, readPlaybackSession, writePlaybackSession } from "./playback-session";
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());
it("ignores damaged or unsupported session data and normalizes invalid settings", () => {
  localStorage.setItem(PLAYBACK_SESSION_KEY, "broken");
  expect(readPlaybackSession()).toBeUndefined();
  localStorage.setItem(PLAYBACK_SESSION_KEY, JSON.stringify({version: 99}));
  expect(readPlaybackSession()).toBeUndefined();
  localStorage.setItem(PLAYBACK_SESSION_KEY, JSON.stringify({version: 1, currentId: "song", queue: ["song", "song", null], position: -2, volume: 9, playbackRate: 0, repeat: 8}));
  expect(readPlaybackSession()).toMatchObject({currentId: "song", queue: ["song"], position: 0, volume: 0.7, playbackRate: 1, repeat: 0});
});
it("uses the old shared speed for both groups until a separate channel speed is saved", () => {
  const saved = { version: 1, playbackRate: 1.25 };
  localStorage.setItem(PLAYBACK_SESSION_KEY, JSON.stringify(saved));
  expect(readPlaybackSession()).toMatchObject({ playbackRate: 1.25, channelPlaybackRate: 1.25 });
  localStorage.setItem(PLAYBACK_SESSION_KEY, JSON.stringify({ ...saved, channelPlaybackRate: 1.75 }));
  expect(readPlaybackSession()).toMatchObject({ playbackRate: 1.25, channelPlaybackRate: 1.75 });
});
it("keeps playback usable when writing browser preferences is blocked", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {throw new Error("Blocked");});
  expect(() => writePlaybackSession({version: 1, queue: [], position: 0, volume: 0.7, playbackRate: 1, muted: false, shuffle: false, repeat: 0, counted: false, ended: false})).not.toThrow();
});
