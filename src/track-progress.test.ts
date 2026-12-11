// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readTrackProgress, TRACK_PROGRESS_KEY, writeTrackProgress } from "./track-progress";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it("ignores malformed data and invalid positions", () => {
  for (const value of ["broken", "null", "[]", "42"]) {
    localStorage.setItem(TRACK_PROGRESS_KEY, value);
    expect(readTrackProgress().size).toBe(0);
  }
  localStorage.setItem(TRACK_PROGRESS_KEY, JSON.stringify({good: 123.5, zero: 0, negative: -2, text: "20", missing: null}));
  expect([...readTrackProgress()]).toEqual([["good", 123.5]]);
});

it("preserves track IDs safely and tolerates unavailable storage", () => {
  writeTrackProgress(new Map([["__proto__", 123], ["song", 456]]));
  expect(readTrackProgress().get("__proto__")).toBe(123);
  vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("Full"); });
  expect(() => writeTrackProgress(new Map([["song", 789]]))).not.toThrow();
  vi.spyOn(localStorage, "getItem").mockImplementation(() => { throw new Error("Blocked"); });
  expect(readTrackProgress().size).toBe(0);
});
