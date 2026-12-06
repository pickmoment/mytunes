import { describe, expect, it } from "vitest";
import { estimateBpm } from "./bpm";
function pulses(bpm: number) {
  const rate = 11025;
  const data = new Float32Array(rate * 30);
  for (let i = 0; i < data.length; i++) {
    const t = (i / rate) % (60 / bpm);
    data[i] = Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t * 35);
  }
  return data;
}
describe("tempo estimation", () => {
  it.each([72, 90, 120, 128, 150])("finds a steady %i BPM beat", (bpm) => {
    expect(
      Math.abs(estimateBpm(pulses(bpm), 11025)! - bpm),
    ).toBeLessThanOrEqual(2);
  });
  it("does not invent tempo for silence or clips shorter than five seconds", () => {
    expect(estimateBpm(new Float32Array(11025 * 10), 11025)).toBeUndefined();
    expect(estimateBpm(new Float32Array(11025 * 3), 11025)).toBeUndefined();
  });
});
