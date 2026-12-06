import { describe, expect, it } from "vitest";
import { analyzeGroove, grooveAt } from "./groove";

const rate = 8000;
const tone = (frequency: number) =>
  Float32Array.from(
    { length: rate },
    (_, i) => Math.sin((2 * Math.PI * frequency * i) / rate) * 0.7,
  );
describe("groove energy", () => {
  it("keeps silence and positions outside the track still", () => {
    const groove = analyzeGroove(new Float32Array(rate), rate);
    expect(grooveAt(groove, 0.5)).toEqual([0, 0, 0]);
    expect(grooveAt(groove, -1)).toEqual([0, 0, 0]);
    expect(grooveAt(groove, 1)).toEqual([0, 0, 0]);
    expect(grooveAt(undefined, 0)).toEqual([0, 0, 0]);
  });
  it("responds differently to bass and treble while keeping energy finite", () => {
    const bass = grooveAt(analyzeGroove(tone(80), rate), 0.6);
    const treble = grooveAt(analyzeGroove(tone(3000), rate), 0.6);
    expect(bass[0]).toBeGreaterThan(bass[2] * 4);
    expect(treble[2]).toBeGreaterThan(treble[0] * 4);
    expect([...bass, ...treble].every(Number.isFinite)).toBe(true);
  });
  it("lets a beat settle gradually without an abrupt cutoff", () => {
    const samples = new Float32Array(rate);
    samples.set(tone(80).slice(0, rate / 4));
    const groove = analyzeGroove(samples, rate);
    expect(grooveAt(groove, 0.3)[0]).toBeGreaterThan(grooveAt(groove, 0.7)[0]);
    expect(grooveAt(groove, 0.3)[0]).toBeGreaterThan(0);
  });
});

it("emits pulses at irregular audible attacks instead of a fixed visual tempo", () => {
  const samples = new Float32Array(rate * 3);
  for (const [time, strength] of [
    [0.2, 0.4],
    [0.83, 1],
    [1.76, 0.6],
  ]) {
    for (let i = 0; i < rate * 0.1; i++)
      samples[Math.floor(time * rate) + i] =
        Math.sin((2 * Math.PI * 80 * i) / rate) *
        Math.exp(-i / (rate * 0.04)) *
        strength;
  }
  const groove = analyzeGroove(samples, rate);
  for (const time of [0.2, 0.83, 1.76])
    expect(
      groove.pulses.some((pulse) => Math.abs(pulse.time - time) < 0.08),
    ).toBe(true);
  expect(groove.pulses.length).toBeLessThanOrEqual(4);
  expect(analyzeGroove(new Float32Array(rate), rate).pulses).toEqual([]);
});
