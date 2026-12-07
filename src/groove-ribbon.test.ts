import { expect, it } from "vitest";
import { ribbonPaths } from "./groove-ribbon";
import type { Groove } from "./groove";

const source: Groove = {
  duration: 4,
  bands: [new Float32Array(400).fill(0.8), new Float32Array(400).fill(0.4), new Float32Array(400).fill(0.15)],
  pulses: [{ time: 0.5, strength: 1 }],
};
const sustained = { ...source, pulses: [] };

it("gives the silk substantial width, with narrow folds and wider faces", () => {
  const ribbons = ribbonPaths(source, source, 0.66, 260, 124, 1);
  const widths = ribbons.flatMap(ribbon => ribbon.points.map(point => point.halfWidth * 2));
  expect(Math.max(...widths)).toBeGreaterThan(10);
  expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(4);
  const quiet = ribbonPaths(source, source, 0.66, 260, 124, 0.2);
  expect(Math.max(...quiet.flatMap(ribbon => ribbon.points.map(point => point.halfWidth * 2)))).toBeLessThan(Math.max(...widths));
});

it("bends on an audible attack and recoils in the opposite direction", () => {
  const displacement = (time: number) =>
    ribbonPaths(source, source, time, 260, 124, 1)[0].points[20].y -
    ribbonPaths(sustained, sustained, time, 260, 124, 1)[0].points[20].y;
  expect(displacement(0.48)).toBe(0);
  expect(displacement(0.62)).toBeGreaterThan(5);
  expect(displacement(0.86)).toBeLessThan(-5);
});

it.each([88, 152, 260])("keeps the entire ribbon surface inside a %spx player", width => {
  for (const height of [95, 124]) {
    for (let time = 0.4; time < 1.5; time += 0.025) {
      for (const ribbon of ribbonPaths(source, source, time, width, height, 1)) {
        for (const point of ribbon.points) {
          expect(Number.isFinite(point.halfWidth)).toBe(true);
          expect(point.y - point.halfWidth).toBeGreaterThanOrEqual(0);
          expect(point.y + point.halfWidth + 4).toBeLessThanOrEqual(height);
        }
      }
    }
  }
});
