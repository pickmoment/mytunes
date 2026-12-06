import { describe, expect, it } from "vitest";
import type { Groove } from "./groove";
import { rainImpacts } from "./rain";
const signal = (strength: number): Groove => ({ duration: 5, bands: [new Float32Array(5), new Float32Array(5), new Float32Array(5)], pulses: [{ time: 1, strength }] });
describe("audio-driven rain", () => {
  it("has no clock-driven drops during silence or after old ripples fade", () => {
    expect(rainImpacts(undefined, undefined, 2, 260, 96)).toEqual([]);
    const groove = signal(1);
    expect(rainImpacts(groove, groove, 4, 260, 96)).toEqual([]);
  });
  it("produces more drops for strong attacks and keeps overhead impact points within the surface", () => {
    const quiet = signal(0.2), strong = signal(1);
    const drops = rainImpacts(strong, strong, 1.2, 152, 133);
    expect(drops.length).toBeGreaterThan(rainImpacts(quiet, quiet, 1.2, 152, 133).length);
    expect(drops.every(drop => drop.x > 0 && drop.x < 152 && drop.y > 0 && drop.y < 133)).toBe(true);
  });
  it("reconstructs the same impacts after seeking and places stereo channels apart", () => {
    const groove = signal(1);
    const first = rainImpacts(groove, groove, 1.4, 260, 96);
    rainImpacts(groove, groove, 3, 260, 96);
    expect(rainImpacts(groove, groove, 1.4, 260, 96)).toEqual(first);
    expect(rainImpacts(groove, undefined, 1.2, 260, 96)).not.toEqual(rainImpacts(undefined, groove, 1.2, 260, 96));
  });
});
