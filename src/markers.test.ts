import { expect, it } from "vitest";
import { addTrackMarker, adjacentMarker, importMarkerText, markerTime, trackMarkers, validateMarkers } from "./markers";
import { createYouTubeTrack } from "./youtube";

it("allows unnamed markers, trims optional names and sorts by time", () => {
  expect(validateMarkers({ duration: 60 }, [
    { id: "b", title: " Chorus ", time: 20.125 }, { id: "a", title: "  ", time: 0 },
  ])).toEqual([{ id: "a", time: 0 }, { id: "b", title: "Chorus", time: 20.125 }]);
  expect(addTrackMarker({ ...createYouTubeTrack("M7lc1UVf-VE", ""), duration: 60 }, 12)[0])
    .toMatchObject({ time: 12 });
  expect(markerTime(3723.125)).toBe("62:03.125");
});
it("rejects invalid, duplicate and out-of-track markers", () => {
  for (const time of [-1, NaN, Infinity, 60.1])
    expect(() => validateMarkers({ duration: 60 }, [{ id: "a", time }])).toThrow();
  expect(() => validateMarkers({ duration: 60 }, [{ id: "a", time: 0 }, { id: "b", time: 0 }])).toThrow("같은 시점");
  expect(() => validateMarkers({ duration: 60 }, [{ id: "a", time: 0 }, { id: "a", time: 10 }])).toThrow();
  expect(() => validateMarkers({ duration: 60 }, [{ id: "a", title: "x".repeat(101), time: 0 }])).toThrow();
  expect(validateMarkers({ duration: 0 }, [{ id: "a", time: 999 }])).toHaveLength(1);
  expect(validateMarkers({ duration: 60 }, [])).toEqual([]);
});

it("imports and saves 500 markers while rejecting larger imports or totals", () => {
  const track = { duration: 600 };
  const text = Array.from({ length: 500 }, (_, time) => `${Math.floor(time / 60)}:${String(time % 60).padStart(2, "0")} 곡 ${time + 1}`).join("\n");
  const markers = importMarkerText(track, [], text);
  expect(validateMarkers(track, markers)).toHaveLength(500);
  expect(markers.at(-1)).toMatchObject({ time: 499, title: "곡 500" });
  expect(() => importMarkerText(track, [], `${text}\n8:20 다음 곡`)).toThrow("한 번에 마커 500개");
  expect(() => importMarkerText(track, markers, "8:20 다음 곡")).toThrow("곡마다 최대 500개");
});

it("finds title-first entries from timestamp placement and ignores surrounding prose and URLs", () => {
  const text = [
    "아래에서 들을 수 있는 곡입니다.",
    "첫 소절 [0:00](https://example.com/start) 두 번째 [0:15] 테이크 [0:30](https://example.com/next)",
    "메모 3:00",
    "마지막 곡 [1:02](https://example.com/last) https://example.com/credits",
    "전체 영상은 설명에 있습니다.",
  ].join("\n");
  expect(importMarkerText({ duration: 90 }, [], text)).toMatchObject([
    { title: "첫 소절", time: 0 },
    { title: "두 번째 [0:15] 테이크", time: 30 },
    { title: "마지막 곡", time: 62 },
  ]);
});
it("moves strictly before or after the current marker without wrapping and filters stale out-of-range markers", () => {
  const markers = trackMarkers({ duration: 30, markers: [{ id: "c", time: 20 }, { id: "a", time: 0 }, { id: "b", time: 10 }, { id: "old", time: 40 }] });
  expect(adjacentMarker(markers, 10, -1)?.time).toBe(0);
  expect(adjacentMarker(markers, 10, 1)?.time).toBe(20);
  expect(adjacentMarker(markers, 15, -1)?.time).toBe(10);
  expect(adjacentMarker(markers, 0, -1)).toBeUndefined();
  expect(adjacentMarker(markers, 20, 1)).toBeUndefined();
});
