import { describe, expect, it } from "vitest";
import { nekoBounce } from "./neko-bounce";
import type { Groove } from "./groove";

const signal = (level: number, times = [1, 1.2, 1.4, 1.6, 1.8, 2, 2.2]): Groove => ({
  duration: 5,
  bands: [new Float32Array(50).fill(level), new Float32Array(50).fill(level), new Float32Array(50).fill(level)],
  pulses: times.map(time => ({ time, strength: 1 })),
});
describe("energetic neko jumps", () => {
  it("requires loud low-frequency energy and repeated attacks, and respects mute", () => {
    const loud = signal(1);
    expect(nekoBounce(loud, loud, 1.9, 1).activity).toBeGreaterThan(0.9);
    expect(nekoBounce(signal(0.2), signal(0.2), 1.9, 1).activity).toBe(0);
    expect(nekoBounce(signal(1, []), signal(1, []), 1.9, 1).activity).toBe(0);
    expect(nekoBounce(signal(1, [1]), signal(1, [1]), 1.2, 1).activity).toBeLessThan(0.01);
    expect(nekoBounce(loud, loud, 1.9, 0)).toEqual({ activity: 0, sway: 0, hop: 0, lean: 0, crouch: 0 });
    expect(nekoBounce(loud, loud, 5, 1).activity).toBe(0);
  });
  it("alternates lateral jumps and grows with volume", () => {
    const loud = signal(1);
    expect(nekoBounce(loud, loud, 1.62, 1).sway).toBeGreaterThan(0);
    expect(nekoBounce(loud, loud, 2.02, 1).sway).toBeLessThan(0);
    expect(nekoBounce(loud, loud, 1.96, 1).hop).toBeGreaterThan(10);
    expect(nekoBounce(loud, loud, 1.9, 0.25).hop).toBeLessThan(nekoBounce(loud, loud, 1.9, 1).hop);
  });
  it("lands between jumps, settles after the music calms, and reconstructs seeks", () => {
    const loud = signal(1);
    const first = nekoBounce(loud, loud, 1.9, 1);
    nekoBounce(loud, loud, 4, 1);
    expect(nekoBounce(loud, loud, 1.9, 1)).toEqual(first);
    expect(nekoBounce(loud, loud, 1.76, 1).hop).toBeLessThan(0.01);
    expect(nekoBounce(loud, loud, 3.8, 1).activity).toBe(0);
    for (let time = 0; time < 5; time += 0.01) {
      const pose = nekoBounce(loud, loud, time, 1);
      expect(pose.hop).toBeLessThanOrEqual(16);
      expect(Math.abs(pose.sway)).toBeLessThanOrEqual(13);
    }
  });
  it("winds up and absorbs landing between energetic flights", () => {
    const loud = signal(1);
    const before = nekoBounce(loud, loud, 1.835, 1);
    expect(before.hop).toBe(0);
    expect(before.crouch).toBeGreaterThan(0.6);
    const flying = nekoBounce(loud, loud, 1.96, 1);
    expect(flying.hop).toBeGreaterThan(10);
    expect(flying.crouch).toBe(0);
    const landed = nekoBounce(loud, loud, 2.09, 1);
    expect(landed.hop).toBe(0);
    expect(landed.crouch).toBeGreaterThan(0.7);
  });
});
