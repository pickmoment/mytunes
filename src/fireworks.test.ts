import { describe, expect, it } from "vitest";
import { fireworkFlight, fireworkPoint } from "./fireworks";

describe("overhead radial fireworks", () => {
  it("launches from the bottom before bursting at the exact flight endpoint", () => {
    const start = fireworkFlight(130, 32, 1, 0, 96);
    const rising = fireworkFlight(130, 32, 1, 0.2, 96);
    const burst = fireworkFlight(130, 32, 1, 0.4, 96);
    expect(start.y).toBe(91);
    expect(rising.y).toBeLessThan(start.y);
    expect(rising.y).toBeGreaterThan(32);
    expect(rising.burstAge).toBeLessThan(0);
    expect(burst).toEqual({ x: 130, y: 32, burstAge: 0 });
    expect(fireworkPoint(130, 32, 30, 0, 1, burst.burstAge, 96)).toEqual({ x: burst.x, y: burst.y });
    expect(fireworkFlight(130, 32, 1, 0.5, 96).burstAge).toBeCloseTo(0.1);
  });
  it("starts at the explosion center and spreads into all four directions", () => {
    expect(fireworkPoint(130, 36, 30, 0, 1, 0, 96)).toEqual({ x: 130, y: 36 });
    const points = [0, Math.PI / 2, Math.PI, Math.PI * 1.5].map(angle => fireworkPoint(130, 36, 30, angle, 1, 0.2, 96));
    expect(points[0].x).toBeGreaterThan(130);
    expect(points[1].y).toBeGreaterThan(36);
    expect(points[2].x).toBeLessThan(130);
    expect(points[3].y).toBeLessThan(36);
  });
  it("slows the outward spread and lets particles drift down", () => {
    const point = (age: number) => fireworkPoint(130, 36, 30, 0, 1, age, 96);
    expect(point(0.6).x - point(0.4).x).toBeLessThan(point(0.2).x - point(0).x);
    expect(point(0.6).y).toBeGreaterThan(point(0.2).y);
    expect(fireworkPoint(130, 36, 30, 0, 0.5, 0.2, 96).x).toBeLessThan(point(0.2).x);
  });
});
