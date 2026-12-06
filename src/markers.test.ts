import { expect, it } from "vitest";
import { addTrackMarker, adjacentMarker, markerTime, trackMarkers, validateMarkers } from "./markers";
import { createYouTubeTrack } from "./youtube";

it("allows unnamed markers, trims optional names and sorts by time", () => {
  expect(validateMarkers({ duration: 60 }, [
    { id: "b", title: " Chorus ", time: 20.125 }, { id: "a", title: "  ", time: 0 },
  ])).toEqual([{ id: "a", time: 0 }, { id: "b", title: "Chorus", time: 20.125 }]);
  expect(addTrackMarker({ ...createYouTubeTrack("M7lc1UVf-VE", ""), duration: 60 }, 12)[0])
    .toMatchObject({ time: 12 });
  expect(markerTime(3723.125)).toBe("62:03.125");
});
it("rejects invalid, duplicate and out-of-track markers and enforces the limit", () => {
  for (const time of [-1, NaN, Infinity, 60.1])
    expect(() => validateMarkers({ duration: 60 }, [{ id: "a", time }])).toThrow();
  expect(() => validateMarkers({ duration: 60 }, [{ id: "a", time: 0 }, { id: "b", time: 0 }])).toThrow("같은 시점");
  expect(() => validateMarkers({ duration: 60 }, [{ id: "a", time: 0 }, { id: "a", time: 10 }])).toThrow();
  expect(() => validateMarkers({ duration: 0 }, Array.from({ length: 101 }, (_, i) => ({ id: `${i}`, time: i })))).toThrow("100개");
  expect(() => validateMarkers({ duration: 60 }, [{ id: "a", title: "x".repeat(101), time: 0 }])).toThrow();
  expect(validateMarkers({ duration: 0 }, [{ id: "a", time: 999 }])).toHaveLength(1);
  expect(validateMarkers({ duration: 60 }, [])).toEqual([]);
});
it("moves strictly before or after the current marker without wrapping and filters stale out-of-range markers", () => {
  const markers = trackMarkers({ duration: 30, markers: [{ id: "c", time: 20 }, { id: "a", time: 0 }, { id: "b", time: 10 }, { id: "old", time: 40 }] });
  expect(adjacentMarker(markers, 10, -1)?.time).toBe(0);
  expect(adjacentMarker(markers, 10, 1)?.time).toBe(20);
  expect(adjacentMarker(markers, 15, -1)?.time).toBe(10);
  expect(adjacentMarker(markers, 0, -1)).toBeUndefined();
  expect(adjacentMarker(markers, 20, 1)).toBeUndefined();
});
