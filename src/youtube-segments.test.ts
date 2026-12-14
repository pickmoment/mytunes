import { describe, expect, it } from "vitest";
import { createYouTubeTrack } from "./youtube";
import { createYouTubeSegments, parseVideoTime } from "./youtube-segments";
describe("YouTube segment definitions", () => {
  it.each([["90.5", 90.5], ["1:30", 90], ["01:02:03.5", 3723.5], ["0:00", 0]])("reads timestamp %s", (value, expected) => expect(parseVideoTime(String(value))).toBe(expected));
  it.each(["", "-1", "1:60", "1:2:60", "NaN", "1:2:3:4", "1e3"])('rejects timestamp %s', (value) => expect(parseVideoTime(value)).toBeUndefined());
  const source = { ...createYouTubeTrack("M7lc1UVf-VE", "Full mix"), duration: 600, favorite: true, playCount: 7, tags: ["Mix"], artwork: "https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg" };
  it("creates independent tracks with retained metadata and segment durations", () => {
    const tracks = createYouTubeSegments(source, [{ title: "One", start: 10, end: 90 }, { title: "Two", start: 90, end: 240 }]);
    expect(tracks.map(track => [track.title, track.youtubeStart, track.youtubeEnd, track.duration])).toEqual([["One", 10, 90, 80], ["Two", 90, 240, 150]]);
    expect(tracks[0]).toMatchObject({ artist: source.artist, artwork: source.artwork, tags: ["Mix"], favorite: false, initialInfo: { title: "One" } });
    expect(tracks[0].playCount).toBeUndefined();
    expect(new Set(tracks.map(track => track.id)).size).toBe(2);
    expect(source.duration).toBe(600);
  });
  it("creates 500 independent tracks and rejects a 501st segment", () => {
    const segments = Array.from({ length: 500 }, (_, start) => ({ title: `곡 ${start + 1}`, start, end: start + 1 }));
    const tracks = createYouTubeSegments(source, segments);
    expect(tracks).toHaveLength(500);
    expect(tracks.at(-1)).toMatchObject({ title: "곡 500", youtubeStart: 499, youtubeEnd: 500 });
    expect(() => createYouTubeSegments(source, [...segments, { title: "곡 501", start: 500, end: 501 }])).toThrow("1~500개");
  });
  it.each([
    [{ title: "", start: 0, end: 5 }],
    [{ title: "One", start: -1, end: 5 }],
    [{ title: "One", start: 0, end: 601 }],
    [{ title: "One", start: 5, end: 5.1 }],
    [{ title: "One", start: NaN, end: 5 }],
    [{ title: "One", start: 0, end: 10 }, { title: "Two", start: 9, end: 12 }],
  ])("rejects invalid or overlapping ranges", (...segments) => expect(() => createYouTubeSegments(source, segments)).toThrow());
});

it("recovers plans from legacy generated tracks without altering existing saved plans", async () => {
  const {restoreYouTubeSegmentPlans} = await import("./youtube-segments");
  const original = {...createYouTubeTrack("M7lc1UVf-VE", "Mix"), duration: 60};
  const children = createYouTubeSegments(original, [{title: "One", start: 0, end: 10}, {title: "Two", start: 10, end: 20}]);
  const restored = restoreYouTubeSegmentPlans([original, ...children]);
  expect(restored[0].youtubeSegments).toEqual([{title: "One", start: 0, end: 10}, {title: "Two", start: 10, end: 20}]);
  expect(restored[0].hidden).toBeUndefined();
  expect(restored[1]).toBe(children[0]);
  const cleared = {...original, youtubeSegments: []};
  expect(restoreYouTubeSegmentPlans([cleared, ...children])[0]).toBe(cleared);
});

it("carries source markers inside a generated segment into its relative timeline", () => {
  const source = { ...createYouTubeTrack("M7lc1UVf-VE", "Mix"), duration: 60, markers: [{ id: "before", time: 5 }, { id: "start", time: 10 }, { id: "middle", title: "Solo", time: 15 }, { id: "end", time: 20 }, { id: "after", time: 25 }] };
  const part = createYouTubeSegments(source, [{ title: "Part", start: 10, end: 20 }])[0];
  expect(part.markers).toEqual([{ id: "start", time: 0 }, { id: "middle", title: "Solo", time: 5 }, { id: "end", time: 10 }]);
  expect(source.markers[0].time).toBe(5);
});
