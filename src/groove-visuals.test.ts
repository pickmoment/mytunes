import { describe, expect, it } from "vitest";
import { grooveMotion } from "./groove-motion";
import { ribbonPaths } from "./groove-ribbon";
import { rhythmDots } from "./rhythm-dots";
import { jellyBars } from "./jelly-equalizer";
import type { Groove } from "./groove";

const signal = (bass = 0.8, mid = 0.4, high = 0.15): Groove => ({
  duration: 4,
  bands: [bass, mid, high].map(level => new Float32Array(400).fill(level)) as Groove["bands"],
  pulses: [{ time: 0.5, strength: 1 }, { time: 1.1, strength: 0.8 }, { time: 1.9, strength: 0.9 }],
});
const input = signal();

describe("audio-driven groove visuals", () => {
  it("alternates detected attacks and releases a spring instead of using a fixed beat clock", () => {
    const first = grooveMotion(input, input, 0.55, 1);
    const second = grooveMotion(input, input, 1.15, 1);
    expect(first.direction).toBe(-second.direction);
    expect(first.spring).toBeGreaterThan(0);
    expect(grooveMotion(input, input, 0.75, 1).spring).toBeLessThan(0);
    expect(grooveMotion(input, input, 0.55, 0.5).energy).toBeCloseTo(first.energy * 0.5);
    expect(grooveMotion(input, signal(0), 0.55, 1).balance).toBeLessThan(0);
  });

  it.each([88, 152, 260])("keeps all three visuals finite and inside a %spx player", width => {
    const height = 124;
    for (const time of [0, 0.5, 0.57, 0.8, 1.2, 4]) {
      for (const path of ribbonPaths(input, input, time, width, height, 1)) {
        expect(path.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height)).toBe(true);
      }
      for (const dot of rhythmDots(input, input, time, width, height, 1)) {
        expect([dot.x, dot.y, dot.radius, dot.alpha, dot.sparkle].every(Number.isFinite)).toBe(true);
        expect(dot.x - dot.radius).toBeGreaterThanOrEqual(0);
        expect(dot.x + dot.radius).toBeLessThanOrEqual(width);
        expect(dot.y - dot.radius).toBeGreaterThanOrEqual(0);
        expect(dot.y + dot.radius).toBeLessThanOrEqual(height);
      }
      for (const bar of jellyBars(input, input, time, width, height, 1)) {
        expect([bar.x, bar.y, bar.width, bar.height, bar.lean].every(Number.isFinite)).toBe(true);
        expect(bar.x).toBeGreaterThanOrEqual(0);
        expect(bar.x + bar.width).toBeLessThanOrEqual(width);
        expect(bar.y).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("stays still without an audio signal, during silence, when muted and after the track ends", () => {
    for (const [source, time, gain] of [
      [undefined, 1, 1], [signal(0, 0, 0), 1, 1], [input, 1, 0], [input, 5, 1],
    ] as const) {
      const ribbon = (at: number) => ribbonPaths(source, source, at, 260, 124, gain).map(path => path.points);
      const dots = (at: number) => rhythmDots(source, source, at, 260, 124, gain).map(({x, y, radius, sparkle}) => ({x, y, radius, sparkle}));
      const jelly = (at: number) => jellyBars(source, source, at, 260, 124, gain);
      expect(ribbon(time)).toEqual(ribbon(time + 0.2));
      expect(dots(time)).toEqual(dots(time + 0.2));
      expect(jelly(time)).toEqual(jelly(time + 0.2));
    }
  });

  it("reconstructs the same pose after a seek, and separates bass bending from treble detail", () => {
    const ribbon = ribbonPaths(input, input, 0.58, 260, 124, 1);
    const dots = rhythmDots(input, input, 0.58, 260, 124, 1);
    const jelly = jellyBars(input, input, 0.58, 260, 124, 1);
    ribbonPaths(input, input, 3, 260, 124, 1);
    rhythmDots(input, input, 3, 260, 124, 1);
    jellyBars(input, input, 3, 260, 124, 1);
    expect(ribbonPaths(input, input, 0.58, 260, 124, 1)).toEqual(ribbon);
    expect(rhythmDots(input, input, 0.58, 260, 124, 1)).toEqual(dots);
    expect(jellyBars(input, input, 0.58, 260, 124, 1)).toEqual(jelly);
    expect(ribbonPaths(signal(1, 0, 0), undefined, 0.58, 260, 124, 1)[1].points)
      .not.toEqual(ribbonPaths(signal(0, 0, 1), undefined, 0.58, 260, 124, 1)[1].points);
    expect(jellyBars(input, signal(0.01), 0.58, 260, 124, 1)[0].level)
      .toBeGreaterThan(jellyBars(input, signal(0.01), 0.58, 260, 124, 1).find(bar => bar.channel === 1)!.level);
  });
});
