import { expect, it } from "vitest";
import { YouTubeCompletion } from "./youtube-completion";

it.each([0.5, 1, 1.5, 2])("recognizes a Shorts replay at %s× on the first reset sample", rate => {
  const completion = new YouTubeCompletion();
  expect(completion.observe(78.2, 79.101, rate, 1)).toBe(false);
  expect(completion.observe(0, 79.101, rate, 3)).toBe(true);
  expect(completion.observe(0.1, 79.101, rate, 1)).toBe(false);
});

it("accepts both one-second boundaries, even with buffering at the tail", () => {
  const completion = new YouTubeCompletion();
  expect(completion.observe(79, 80, 1, 1)).toBe(false);
  expect(completion.observe(79, 80, 1, 3)).toBe(false);
  expect(completion.observe(1, 80, 1, 1)).toBe(true);
});

it.each([
  [78.99, 0], [79.9, 1.01], [80, 80], [80, 79.9], [20, 0],
])("does not finish on a clock change from %s to %s outside the replay pattern", (from, to) => {
  const completion = new YouTubeCompletion();
  expect(completion.observe(from, 80, 1, 1)).toBe(false);
  expect(completion.observe(to, 80, 1, 1)).toBe(false);
});

it("keeps the start and end distinct for subsecond clips", () => {
  const completion = new YouTubeCompletion();
  for (const time of [0, 0.2, 0.4, 0.7, 0.8, 0.8]) {
    expect(completion.observe(time, 0.8, 1, 1)).toBe(false);
  }
  expect(completion.observe(0, 0.8, 1, 1)).toBe(true);
});

it.each([2, -1, 5, 0])("discards the previous position on player state %s", state => {
  const completion = new YouTubeCompletion();
  completion.observe(79.9, 80, 1, 1);
  expect(completion.observe(0, 80, 1, state)).toBe(false);
  expect(completion.observe(0.3, 80, 1, 1)).toBe(false);
});

it.each([NaN, Infinity, -1, 500, 20])("discards the end position after a sample of %s", time => {
  const completion = new YouTubeCompletion();
  completion.observe(79.9, 80, 1, 1);
  expect(completion.observe(time, 80, 1, 1)).toBe(false);
  expect(completion.observe(0, 80, 1, 3)).toBe(false);
});

it("does not carry the end position across a reset, duration change or rate change", () => {
  const completion = new YouTubeCompletion();
  completion.observe(79, 80, 1, 1);
  completion.reset();
  expect(completion.observe(0, 80, 1, 1)).toBe(false);
  completion.observe(79, 80, 1, 1);
  expect(completion.observe(0, 79.101, 1, 1)).toBe(false);
  completion.observe(79, 80, 1, 1);
  expect(completion.observe(0, 80, 2, 1)).toBe(false);
});
