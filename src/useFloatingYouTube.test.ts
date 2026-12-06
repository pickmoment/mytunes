import { describe, expect, it } from "vitest";
import { constrainVideo } from "./useFloatingYouTube";
const base = { x: 100, y: 100, width: 360, height: 203, docked: false };
describe("floating video boundaries", () => {
  it("keeps the full panel above the playback controls and inside the viewport", () => {
    const result = constrainVideo({ ...base, x: 2000, y: 2000, width: 3000, height: 3000 }, { width: 390, height: 844, playerHeight: 133 }, 76);
    expect(result).toEqual({ x: 12, y: 12, width: 366, height: 611, docked: false });
    expect(result.y + result.height + 76).toBeLessThanOrEqual(844 - 133 - 12);
  });
  it("enforces usable minimum sizes and clamps saved positions after rotation", () => {
    expect(constrainVideo({ ...base, x: -100, y: -100, width: 1, height: 1 }, { width: 1200, height: 900, playerHeight: 96 })).toEqual({ ...base, x: 12, y: 12, width: 240, height: 200 });
    const result = constrainVideo({ ...base, width: 800, height: 500, x: 600, y: 300 }, { width: 390, height: 600, playerHeight: 133 });
    expect(result.x + result.width).toBeLessThanOrEqual(378);
    expect(result.y + result.height + 38).toBeLessThanOrEqual(455);
  });
});
