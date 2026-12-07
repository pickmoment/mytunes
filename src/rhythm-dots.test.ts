import { expect, it } from "vitest";
import { dotBurstParticles, rhythmDots, rhythmRowWave } from "./rhythm-dots";
import type { Groove } from "./groove";

const source: Groove = {
  duration: 4,
  bands: [new Float32Array(400).fill(0.8), new Float32Array(400).fill(0.55), new Float32Array(400).fill(0.3)],
  pulses: [{ time: 0.5, strength: 1 }, { time: 1.1, strength: 0.9 }],
};

it("sends an audible crest down each row with alternate directions and staggered starts", () => {
  const isolated = { ...source, pulses: [{ time: 0.5, strength: 1 }] };
  const sustained = { ...source, pulses: [] };
  const attack = (time: number, row: number, column: number) =>
    rhythmRowWave(isolated, isolated, time, row, 9, 1)[column] -
    rhythmRowWave(sustained, sustained, time, row, 9, 1)[column];
  expect(attack(0.59, 0, 0)).toBeLessThan(-0.1);
  expect(attack(0.59, 0, 4)).toBe(0);
  expect(attack(0.77, 0, 4)).toBeLessThan(-0.1);
  expect(attack(0.64, 1, 8)).toBeLessThan(-0.1);
  expect(attack(0.64, 1, 0)).toBe(0);
  expect(attack(0.59, 2, 0)).toBeCloseTo(0);
  expect(attack(0.82, 0, 0)).toBeGreaterThan(0);
});

it("keeps row waves still without music or when muted, and reconstructs them after seeking", () => {
  const at = rhythmRowWave(source, source, 0.72, 0, 9, 1);
  rhythmRowWave(source, source, 3, 0, 9, 1);
  expect(rhythmRowWave(source, source, 0.72, 0, 9, 1)).toEqual(at);
  for (const row of [0, 1, 2]) {
    expect(rhythmRowWave(undefined, undefined, 1, row, 9, 1).every(value => value === 0)).toBe(true);
    expect(rhythmRowWave(source, source, 0.72, row, 9, 0).every(value => value === 0)).toBe(true);
  }
});

it("pops only selected dots on strong attacks, then refills them at the same grid anchors", () => {
  const isolated = { ...source, pulses: [{ time: 0.5, strength: 1 }] };
  const frame = (time: number, scale = 1) => rhythmDots(isolated, isolated, time, 260, 124, scale);
  expect(frame(0.49).every(dot => !dot.burst)).toBe(true);
  const inflated = frame(0.57).filter(dot => dot.burst);
  expect(inflated.length).toBeGreaterThan(0);
  expect(inflated.length).toBeLessThan(frame(0.57).length / 2);
  expect(inflated.some(dot => dot.radius > dot.burst!.baseRadius * 1.3)).toBe(true);
  const popped = frame(0.78).filter(dot => dot.burst);
  expect(popped.every(dot => dot.radius < dot.burst!.baseRadius * 0.4)).toBe(true);
  expect(frame(1.3).every(dot => !dot.burst)).toBe(true);
  expect(frame(0.7, 0).every(dot => !dot.burst)).toBe(true);
  const weak = { ...source, pulses: [{ time: 0.5, strength: 0.4 }] };
  expect(rhythmDots(weak, weak, 0.7, 260, 124, 1).every(dot => !dot.burst)).toBe(true);
  const beforeSeek = frame(0.72);
  frame(2.3);
  expect(frame(0.72)).toEqual(beforeSeek);
});

it.each([88, 260])("keeps burst particles on the %spx canvas and fades them away", width => {
  const isolated = { ...source, pulses: [{ time: 0.5, strength: 1 }] };
  let visible = 0;
  for (const time of [0.6, 0.72, 0.9, 1.05]) {
    const dots = rhythmDots(isolated, isolated, time, width, 124, 1);
    for (const dot of dots) {
      const particles = dotBurstParticles(dot, width, 124);
      visible += particles.length;
      for (const particle of particles) {
        expect(particle.x - particle.radius).toBeGreaterThanOrEqual(0);
        expect(particle.x + particle.radius).toBeLessThanOrEqual(width);
        expect(particle.y - particle.radius).toBeGreaterThanOrEqual(0);
        expect(particle.y + particle.radius).toBeLessThanOrEqual(124);
        expect(particle.alpha).toBeGreaterThan(0);
      }
    }
  }
  expect(visible).toBeGreaterThan(0);
  expect(rhythmDots(isolated, isolated, 1.3, width, 124, 1).flatMap(dot => dotBurstParticles(dot, width, 124))).toHaveLength(0);
});

it.each([88, 260])("preserves the original three-row grid at rest and keeps active dots near their anchors at %spx", width => {
  const height = 124;
  const columns = width < 160 ? 7 : 9;
  const unit = Math.min(width / (columns + 2), height / 6);
  const resting = rhythmDots(undefined, undefined, 0, width, height, 1);
  expect(resting).toHaveLength(columns * 3);
  for (const dot of resting) {
    const x = width / 2 + (dot.id % columns - (columns - 1) / 2) * unit;
    const y = height / 2 + (Math.floor(dot.id / columns) - 1) * unit * 1.1;
    expect(dot.x).toBeCloseTo(x);
    expect(dot.y).toBeCloseTo(y);
    for (const time of [0.5, 0.67, 0.96, 1.25, 1.6]) {
      const active = rhythmDots(source, source, time, width, height, 1).find(item => item.id === dot.id)!;
      expect(Math.abs(active.x - x)).toBeLessThan(unit * 0.6);
      expect(Math.abs(active.y - y)).toBeLessThan(unit * 0.9);
    }
  }
});

it("mixes individual takeoffs with grounded dots and paints the nearest spheres last", () => {
  const dots = rhythmDots(source, source, 0.67, 260, 124, 1);
  expect(dots.some(dot => dot.shadowY - dot.y > 3)).toBe(true);
  expect(dots.some(dot => Math.abs(dot.shadowY - dot.y) < 0.01)).toBe(true);
  expect(new Set(dots.map(dot => Math.round((dot.shadowY - dot.y) * 10))).size).toBeGreaterThan(5);
  const radii = dots.map(dot => dot.radius);
  expect(Math.max(...radii) / Math.min(...radii)).toBeGreaterThan(2);
  expect(dots.map(dot => dot.depth)).toEqual(dots.map(dot => dot.depth).sort((a, b) => a - b));
});

it("changes each dot's size with its depth and expands the occupied region over time", () => {
  const sustained = { ...source, pulses: [] };
  const first = rhythmDots(sustained, sustained, 0.6, 260, 124, 1);
  const next = rhythmDots(sustained, sustained, 1.6, 260, 124, 1);
  let approaching = 0, receding = 0;
  for (const dot of first) {
    const moved = next.find(item => item.id === dot.id)!;
    if (moved.depth > dot.depth + 0.1) {
      approaching++;
      expect(moved.radius).toBeGreaterThan(dot.radius);
    }
    if (moved.depth < dot.depth - 0.1) {
      receding++;
      expect(moved.radius).toBeLessThan(dot.radius);
    }
  }
  expect(approaching).toBeGreaterThan(0);
  expect(receding).toBeGreaterThan(0);
  const span = (dots: typeof first) => Math.max(...dots.map(dot => dot.x)) - Math.min(...dots.map(dot => dot.x));
  expect(Math.abs(span(first) - span(next))).toBeGreaterThan(2);
});

it.each([88, 152, 260])("keeps stretched dots inside a %spx player throughout their jumps", width => {
  for (const height of [95, 124]) {
    for (let time = 0; time <= 4; time += 0.1) {
      for (const dot of rhythmDots(source, source, time, width, height, 1)) {
        const extent = dot.radius * Math.sqrt(dot.stretch);
        expect(dot.x - extent).toBeGreaterThanOrEqual(0);
        expect(dot.x + extent).toBeLessThanOrEqual(width);
        expect(dot.y - extent).toBeGreaterThanOrEqual(0);
        expect(dot.y + extent).toBeLessThanOrEqual(height);
      }
    }
  }
});
