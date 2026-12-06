import { describe, expect, it } from "vitest";
import {
  enforceRecentLimit,
  getRecentTracks,
  mergePlayCounts,
} from "./listening-history";
import type { Track } from "./types";
const song = (index: number): Track => ({
  id: String(index),
  title: `Song ${index}`,
  artist: "Artist",
  album: "",
  genre: "",
  duration: 60,
  source: "local",
  format: "MP3",
  size: 1,
  favorite: false,
  addedAt: index,
  analysis: "done",
  lastPlayedAt: index + 1,
  playCount: index,
});
describe("recent listening", () => {
  it("keeps the latest 50 without mutating input or deleting music", () => {
    const input = Array.from({ length: 55 }, (_, i) => song(i));
    const saved = enforceRecentLimit(input);
    expect(saved).toHaveLength(55);
    expect(getRecentTracks(saved)).toHaveLength(50);
    expect(getRecentTracks(saved)[0].id).toBe("54");
    expect(getRecentTracks(saved)[49].id).toBe("5");
    expect(input[0].recentRemovedAt).toBeUndefined();
    expect(saved[0].playCount).toBe(0);
  });
  it("does not refill removed entries with previously evicted songs", () => {
    const saved = enforceRecentLimit(
      Array.from({ length: 55 }, (_, i) => song(i)),
    );
    const removed = saved.map((track) =>
      track.id === "54" || track.id === "53"
        ? { ...track, recentRemovedAt: track.lastPlayedAt }
        : track,
    );
    expect(getRecentTracks(removed)).toHaveLength(48);
    expect(getRecentTracks(removed).some((track) => Number(track.id) < 5)).toBe(
      false,
    );
  });
  it("includes a dismissed song again after a new playback and excludes invalid dates", () => {
    const hidden = { ...song(1), recentRemovedAt: 2 };
    expect(getRecentTracks([hidden])).toEqual([]);
    const replayed = {
      ...hidden,
      lastPlayedAt: 100,
      recentRemovedAt: undefined,
    };
    expect(
      getRecentTracks([replayed, { ...song(2), lastPlayedAt: NaN }]),
    ).toEqual([replayed]);
  });
});
describe("play count reset", () => {
  it("does not revive stale counts after a reset", () => {
    const stale = { playCount: 25 };
    const reset = { playCount: 0, playCountResetAt: 100 };
    expect(mergePlayCounts(stale, reset).playCount).toBe(0);
    expect(mergePlayCounts(reset, stale).playCount).toBe(0);
  });
  it("preserves new plays after a reset while rejecting an older generation", () => {
    expect(
      mergePlayCounts(
        { playCount: 0, playCountResetAt: 100 },
        { playCount: 2, playCountResetAt: 100 },
      ).playCount,
    ).toBe(2);
    expect(
      mergePlayCounts(
        { playCount: 50, playCountResetAt: 100 },
        { playCount: 0, playCountResetAt: 200 },
      ).playCount,
    ).toBe(0);
  });
});
