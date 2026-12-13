import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { YouTubeCompletion } from "./youtube-completion";

let clock: number;
beforeEach(() => { clock = 0; vi.spyOn(performance, "now").mockImplementation(() => clock); });
afterEach(() => vi.restoreAllMocks());

function setup(rate = 2, duration = 79.101) {
  const completion = new YouTubeCompletion();
  const at = (time: number, state = 1, milliseconds = 250, length = duration) => {
    clock += milliseconds;
    return completion.observe(time, length, rate, state);
  };
  const tail = () => {
    const step = rate * 0.25;
    for (let elapsed = 0; elapsed < 3; elapsed += step) expect(at(duration - 0.1 - 3 + elapsed)).toBe(false);
    expect(at(duration - 0.1)).toBe(false);
  };
  return { completion, at, tail };
}

it.each([0.5, 1, 1.5, 2])("confirms a natural Shorts replay at %s× only after the restarted clock progresses", rate => {
  const { at, tail } = setup(rate);
  tail();
  expect(at(0, 3)).toBe(false);
  expect(at(0.1, 1, 250)).toBe(false);
  expect(at(0.1 + rate * 0.25)).toBe(true);
  expect(at(0.1 + rate * 0.5)).toBe(false);
});

it("never completes because the clock reaches or stalls at the end", () => {
  const { at, tail } = setup();
  tail();
  for (let i = 0; i < 12; i++) expect(at(79.101)).toBe(false);
});

it("confirms a complete replay when the precise duration is unavailable and metadata stays rounded", () => {
  const { at } = setup(1, 80);
  for (let time = 76; time <= 79; time += 0.25) expect(at(time)).toBe(false);
  expect(at(0, 3, 150)).toBe(false);
  expect(at(0.1)).toBe(false);
  expect(at(0.35)).toBe(true);
});

it("rejects a sudden near-end seek followed by a reset", () => {
  const { at } = setup();
  at(20); at(78.9);
  expect(at(0, 3)).toBe(false);
  expect(at(0.4)).toBe(false);
  expect(at(0.9)).toBe(false);
});

it("requires enough real time to have reached the end before the reset", () => {
  const { at } = setup();
  for (const time of [75, 75.5, 76, 76.5, 77, 77.5, 78, 78.5]) at(time);
  expect(at(0, 3, 100)).toBe(false);
  expect(at(0.3)).toBe(false);
  expect(at(0.8)).toBe(false);
});

it("rejects buffering near the end that returns to the unfinished position", () => {
  const { at, tail } = setup();
  tail();
  expect(at(0, 3)).toBe(false);
  expect(at(78.9)).toBe(false);
  expect(at(79.101)).toBe(false);
});

it.each([2, -1, 5])("discards a replay candidate after player state %s", state => {
  const { at, tail } = setup();
  tail(); at(0, 3);
  expect(at(0, state)).toBe(false);
  expect(at(0.3)).toBe(false);
  expect(at(0.8)).toBe(false);
});

it.each([NaN, Infinity, -1, 500])("discards an invalid clock sample %s", time => {
  const { at, tail } = setup();
  tail();
  expect(at(time)).toBe(false);
  expect(at(0, 3)).toBe(false);
  expect(at(0.3)).toBe(false);
  expect(at(0.8)).toBe(false);
});

it("discards evidence on an app seek, source change, long sampling gap or duration change", () => {
  for (const interrupt of ["reset", "gap", "duration"] as const) {
    const { completion, at, tail } = setup();
    tail();
    if (interrupt === "reset") completion.reset();
    expect(at(0, 3, interrupt === "gap" ? 3000 : 250, interrupt === "duration" ? 80 : 79.101)).toBe(false);
    expect(at(0.3)).toBe(false);
    expect(at(0.8)).toBe(false);
  }
});

it("expires a reset that does not promptly resume normal playback", () => {
  const { at, tail } = setup();
  tail(); at(0, 3);
  expect(at(0.3, 1, 2500)).toBe(false);
  expect(at(0.8)).toBe(false);
});
