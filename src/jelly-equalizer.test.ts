import { expect, it } from "vitest";
import { jellyBars, jellyExpression } from "./jelly-equalizer";
import type { Groove } from "./groove";

it("blinks independently, reopens its eyes and holds a quiet smile without audio", () => {
  const face = (time: number, index = 0) => jellyExpression(time, index, 0.8, 0.7, 0.3, 0.4);
  expect(face(0.08).eyes).toBeLessThan(0.1);
  expect(face(0.18).eyes).toBe(1);
  expect(face(0.08, 1).eyes).toBe(1);
  expect(face(0.31).eyes).toBeLessThan(0.1);
  expect(face(0.45).eyes).toBe(1);
  expect(jellyExpression(0.08, 0, 0, 0, 0, 0)).toEqual(jellyExpression(2, 0, 0, 0, 0, 0));
  expect(jellyExpression(0.08, 0, 0, 0, 0, 0).mouth).toBe(0);
});

it("opens its mouth with musical energy and reproduces facial expressions after seeking", () => {
  const singing = jellyExpression(0.58, 2, 0.8, 0.9, 0.3, 0.6);
  expect(singing.mouth).toBeGreaterThan(jellyExpression(0.58, 2, 0.8, 0.05, 0.02, 0).mouth);
  jellyExpression(20, 2, 0.8, 0.9, 0.3, 0.6);
  expect(jellyExpression(0.58, 2, 0.8, 0.9, 0.3, 0.6)).toEqual(singing);
});

it("starts low with a visible body in quiet passages and retains strong upward movement", () => {
  const bars = (energy: number, gain = 1) => {
    const signal: Groove = {
      duration: 1,
      bands: [new Float32Array(100).fill(energy), new Float32Array(100).fill(energy), new Float32Array(100).fill(energy)],
      pulses: [],
    };
    return jellyBars(signal, signal, 0.5, 260, 124, gain);
  };
  const quiet = bars(0.001);
  expect(quiet.every(bar => bar.height - bar.headHeight * 0.88 >= bar.headHeight * 0.4)).toBe(true);
  expect(quiet[0].height).toBeLessThan(124 * 0.22);
  expect(bars(0.01)[0].height).toBeGreaterThan(quiet[0].height);
  expect(bars(0.1)[0].height).toBeGreaterThan(bars(0.01)[0].height);
  expect(bars(1)[0].height).toBeGreaterThan(bars(0.1)[0].height);
  expect(bars(1)[0].height).toBeGreaterThan(124 * 0.65);
  expect(bars(0.001, 0)[0].height).toBe(bars(0)[0].height);
});

it.each([88, 152, 260])("leaves room for faces and antennae in a %spx-wide player", width => {
  const signal: Groove = {
    duration: 4,
    bands: [new Float32Array(400).fill(1), new Float32Array(400).fill(1), new Float32Array(400).fill(1)],
    pulses: [{ time: 0.5, strength: 1 }],
  };
  for (const height of [95, 124]) {
    for (const time of [0, 0.5, 0.55, 0.58, 0.8, 4]) {
      for (const bar of jellyBars(signal, signal, time, width, height, 1)) {
        const headTop = bar.y - bar.headHeight * 0.12;
        const antennaTop = headTop - bar.headHeight * (0.23 + bar.face.antenna * 0.4) - 1;
        expect(antennaTop).toBeGreaterThanOrEqual(0);
        expect(bar.y + bar.headHeight * 0.88).toBeLessThanOrEqual(height);
        expect(bar.x + bar.width / 2 - bar.headWidth / 2).toBeGreaterThanOrEqual(0);
        expect(bar.x + bar.width / 2 + bar.headWidth / 2).toBeLessThanOrEqual(width);
      }
    }
  }
});
