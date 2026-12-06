import { describe, expect, it } from "vitest";
import { launchWaterDrop, waterPosition } from "./fountain-physics";
import type { Groove } from "./groove";
const loud: Groove = {
  duration: 10,
  bands: [
    new Float32Array(1000).fill(1),
    new Float32Array(1000).fill(0.2),
    new Float32Array(1000).fill(0.1),
  ],
  pulses: [],
};
describe("fountain trajectories", () => {
  it("rises, turns at the apex and falls back to the floor", () => {
    const drop = launchWaterDrop(loud, 2, 1, 260, 95)!;
    const start = waterPosition(drop, 0),
      apex = waterPosition(drop, drop.flight / 2),
      end = waterPosition(drop, drop.flight);
    expect(apex.y).toBeLessThan(start.y);
    expect(waterPosition(drop, drop.flight * 0.8).y).toBeGreaterThan(apex.y);
    expect(end.y).toBeCloseTo(start.y);
    expect(end.x).toBeGreaterThanOrEqual(6);
    expect(end.x).toBeLessThanOrEqual(254);
  });
  it("changes launch direction over time without reshaping existing drops", () => {
    const first = launchWaterDrop(loud, 2, 1, 260, 95)!;
    const later = launchWaterDrop(loud, 2, 3, 260, 95)!;
    expect(first.vx).not.toBeCloseTo(later.vx);
    const before = waterPosition(first, 0.3);
    launchWaterDrop(loud, 2, 5, 260, 95);
    expect(waterPosition(first, 0.3)).toEqual(before);
  });
  it("does not emit water without audible energy", () => {
    expect(launchWaterDrop(undefined, 2, 1, 260, 95)).toBeUndefined();
    expect(launchWaterDrop(loud, 2, -1, 260, 95)).toBeUndefined();
  });
});

it("opens 1, 3, 5 and 7 nozzles as the music grows stronger", () => {
  const signal = (bass: number, pulse = false): Groove => ({
    duration: 10,
    bands: [
      new Float32Array(1000).fill(bass),
      new Float32Array(1000),
      new Float32Array(1000),
    ],
    pulses: pulse ? [{ time: 1, strength: 1 }] : [],
  });
  const count = (groove: Groove) =>
    Array.from({ length: 7 }, (_, jet) =>
      launchWaterDrop(groove, jet, 1, 260, 95),
    ).filter(Boolean).length;
  expect(count(signal(0.52))).toBe(1);
  expect(count(signal(0.75))).toBe(3);
  expect(count(loud)).toBe(5);
  expect(count(signal(1, true))).toBe(7);
});
