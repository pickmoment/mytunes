import { describe, expect, it } from "vitest";
import { hifiColumns } from "./hifi";
import type { Groove } from "./groove";

const signal = (bass: number, mid = bass, treble = bass): Groove => ({
  duration: 4,
  bands: [new Float32Array(40).fill(bass), new Float32Array(40).fill(mid), new Float32Array(40).fill(treble)],
  pulses: [],
});

describe("hi-fi light meters", () => {
  it("leaves only the unlit grid for silence, missing audio, mute and ended tracks", () => {
    for (const columns of [
      hifiColumns(undefined, undefined, 1, 260, 1),
      hifiColumns(signal(0), signal(0), 1, 260, 1),
      hifiColumns(signal(1), signal(1), 1, 260, 0),
      hifiColumns(signal(1), signal(1), 5, 260, 1),
    ]) expect(columns.every(column => column.level === 0 && column.peak === 0)).toBe(true);
  });
  it("shows distinct frequency bands, channels and volume", () => {
    const left = signal(1, 0.25, 0), right = signal(0.04);
    const columns = hifiColumns(left, right, 1, 260, 1);
    expect(columns[0].level).toBe(1);
    expect(columns[9].level).toBe(0);
    expect(columns[10].level).toBeCloseTo(0.2);
    expect(hifiColumns(left, right, 1, 260, 0.25)[0].level).toBe(0.25);
  });
  it("holds and releases peaks from audio history without leaking state across seeks", () => {
    const groove = signal(0);
    groove.bands[0].fill(1, 0, 10);
    const first = hifiColumns(groove, groove, 1.1, 152, 1);
    expect(first[0].peak).toBeGreaterThan(first[0].level);
    expect(hifiColumns(groove, groove, 1.6, 152, 1)[0].peak).toBeLessThan(first[0].peak);
    hifiColumns(groove, groove, 3, 152, 1);
    expect(hifiColumns(groove, groove, 1.1, 152, 1)).toEqual(first);
    expect(first.every(column => column.x >= 0 && column.x + column.width <= 152)).toBe(true);
    expect(first).toHaveLength(14);
  });
});
