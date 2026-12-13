import { expect, it } from "vitest";
import { sketchSnailLayout, sketchSnailPose, sketchStageLights } from "./sketch-snail";
import type { Groove } from "./groove";

const signal = (level: number): Groove => ({
  duration: 5,
  bands: [1, 0.6, 0.4].map(band => new Float32Array(100).fill(band * level)) as Groove["bands"],
  pulses: [{ time: 1, strength: 1 }, { time: 2, strength: 0.9 }],
});

it("keeps the sketch still when silent, muted or past the end", () => {
  const rest = sketchSnailPose(undefined, undefined, 0, 1);
  expect(sketchSnailPose(signal(0), signal(0), 1.12, 1)).toEqual(rest);
  expect(sketchSnailPose(signal(1), signal(1), 1.12, 0)).toEqual(rest);
  expect(sketchSnailPose(signal(1), signal(1), 6, 1)).toEqual(rest);
});

it("animates the new left-facing silhouette with long bare feelers and a pumping shell", () => {
  const groove = signal(1), quiet = signal(0.01);
  const loud = sketchSnailPose(groove, groove, 1.05, 1);
  const tucked = sketchSnailPose(quiet, quiet, 1.05, 1);
  expect(loud.reach).toBeLessThan(0);
  expect(loud.tilt).toBeGreaterThan(0);
  expect(loud.feelers[0].length).toBeGreaterThan(tucked.feelers[0].length + 20);
  expect(loud.shellWidth).toBeGreaterThan(1.2);
  expect(loud.mouth).toBeGreaterThan(0.9);
  sketchSnailPose(groove, groove, 3, 1);
  expect(sketchSnailPose(groove, groove, 1.05, 1)).toEqual(loud);
});

it("stages a large centered lead in front of two smaller backing dancers on desktop and mobile", () => {
  for (const [width, height] of [[260, 96], [152, 133], [120, 80]]) {
    const slots = sketchSnailLayout(width, height);
    expect(slots).toHaveLength(3);
    for (const slot of slots) {
      expect(slot.x).toBeGreaterThanOrEqual(0);
      expect(slot.y).toBeGreaterThanOrEqual(0);
      expect(slot.x + slot.width).toBeLessThanOrEqual(width);
      expect(slot.y + slot.height).toBeLessThanOrEqual(height);
    }
    const [left, lead, right] = slots;
    const renderedSize = (slot: typeof lead) => Math.min(slot.width / 200, slot.height / 156) * slot.size;
    expect(lead.x + lead.width / 2).toBeCloseTo(width / 2);
    expect(renderedSize(lead)).toBeGreaterThan(renderedSize(left) * 1.7);
    expect(renderedSize(lead)).toBeGreaterThan(renderedSize(right) * 1.7);
    expect(lead.height).toBeGreaterThan(left.height);
    expect(lead.opacity).toBeGreaterThan(left.opacity);
    expect(lead.delay).toBe(0);
    expect(left.x + left.width / 2).toBeGreaterThan(width * 0.25);
    expect(right.x + right.width / 2).toBeLessThan(width * 0.75);
    expect(left.mirror).toBe(true);
    expect(right.mirror).toBe(false);
    expect(new Set(slots.map(slot => slot.delay)).size).toBe(3);
  }
});

it("keeps lighting soft while showing beat changes in brightness, width and direction", () => {
  const groove = signal(0.2);
  const lights = (time: number) => sketchStageLights(groove, groove, time, 260, 96, Math.sqrt(0.35));
  const before = lights(0.99)[1], beat = lights(1.08)[1], later = lights(1.45)[1];
  expect(beat.brightness).toBeGreaterThan(0.065);
  expect(beat.brightness).toBeLessThanOrEqual(0.17);
  expect(beat.brightness).toBeGreaterThan(before.brightness * 3);
  expect(beat.brightness).toBeGreaterThan(later.brightness * 2);
  expect(beat.radius).toBeGreaterThan(before.radius * 1.25);
  expect(Math.abs(beat.source - later.source)).toBeGreaterThan(5);
  expect(beat.color).not.toBe(later.color);
  const loud = signal(1);
  for (const light of [false, true]) {
    for (let time = 1; time < 1.5; time += 0.01) {
      for (const cue of sketchStageLights(loud, loud, time, 260, 96, 1, light)) {
        expect(cue.brightness).toBeLessThanOrEqual(light ? 0.14 : 0.17);
      }
    }
  }
});

it("holds the lights still in silence and when muted, and restores a cue after seeking", () => {
  const quiet = signal(0), groove = signal(1);
  const rest = sketchStageLights(undefined, undefined, 0, 152, 133, 1);
  expect(sketchStageLights(quiet, quiet, 1.08, 152, 133, 1)).toEqual(rest);
  expect(sketchStageLights(groove, groove, 1.08, 152, 133, 0)).toEqual(rest);
  expect(sketchStageLights(groove, groove, 6, 152, 133, 1)).toEqual(rest);
  const cue = sketchStageLights(groove, groove, 1.08, 152, 133, 1);
  sketchStageLights(groove, groove, 3, 152, 133, 1);
  expect(sketchStageLights(groove, groove, 1.08, 152, 133, 1)).toEqual(cue);
});
