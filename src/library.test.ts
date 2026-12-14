import { describe, expect, it } from "vitest";
import { emptyFilters, filterTracks, formatTime, isAudioFile } from "./library";
import type { Sort, Track } from "./types";
const base: Track = {
  id: "1",
  title: "Sunday Walk",
  artist: "Summer Trio",
  album: "Green Room",
  genre: "Jazz",
  year: 2024,
  bpm: 92,
  duration: 125,
  source: "local",
  format: "FLAC",
  size: 1000,
  favorite: false,
  addedAt: 1,
  analysis: "done",
};
const tracks: Track[] = [
  base,
  {
    ...base,
    id: "2",
    title: "Night Drive",
    artist: "Dawn",
    genre: "Electronic",
    bpm: 128,
    source: "url",
    addedAt: 2,
  },
  {
    ...base,
    id: "3",
    title: "Untitled",
    genre: "",
    bpm: undefined,
    addedAt: 3,
  },
];
it.each<Sort>(["added", "title", "artist", "bpm", "duration", "plays", "played"])(
  "sorts %s in both directions without changing the input",
  (sort) => {
    const input = [
      { ...base, id: "low", title: "가", artist: "가", addedAt: 1, bpm: 80, duration: 60, playCount: 1, lastPlayedAt: 10 },
      { ...base, id: "high", title: "나", artist: "나", addedAt: 2, bpm: 120, duration: 180, playCount: 5, lastPlayedAt: 20 },
    ];
    expect(filterTracks(input, emptyFilters, sort, "asc").map(t => t.id)).toEqual(["low", "high"]);
    expect(filterTracks(input, emptyFilters, sort, "desc").map(t => t.id)).toEqual(["high", "low"]);
    expect(input.map(t => t.id)).toEqual(["low", "high"]);
  },
);
it("keeps unknown BPM and unplayed tracks last in both directions", () => {
  expect(filterTracks(tracks, emptyFilters, "bpm", "desc").map(t => t.id)).toEqual(["2", "1", "3"]);
  const input = [
    { ...base, id: "never" },
    { ...base, id: "recent", lastPlayedAt: 20 },
    { ...base, id: "older", lastPlayedAt: 10 },
  ];
  expect(filterTracks(input, emptyFilters, "played", "asc").map(t => t.id)).toEqual(["older", "recent", "never"]);
  expect(filterTracks(input, emptyFilters, "played", "desc").map(t => t.id)).toEqual(["recent", "older", "never"]);
});
describe("music discovery", () => {
  it("matches decomposed Korean filenames from macOS", () => {
    const koreanTrack = { ...base, title: "일요일 아침".normalize("NFD") };
    expect(
      filterTracks(
        [koreanTrack],
        { ...emptyFilters, query: "일요일" },
        "added",
      ),
    ).toHaveLength(1);
  });
  it("searches multiple metadata fields with case-insensitive AND terms", () => {
    expect(
      filterTracks(
        tracks,
        { ...emptyFilters, query: "SUMMER green jazz 2024" },
        "added",
      ).map((t) => t.id),
    ).toEqual(["1"]);
  });
  it("finds tracks by saved marker names and combines those names with track metadata", () => {
    const marked = { ...base, markers: [{ id: "intro", time: 1 }, { id: "chorus", time: 25, title: "마지막 Chorus".normalize("NFD") }] };
    const input = [marked, ...tracks.slice(1)];
    expect(filterTracks(input, { ...emptyFilters, query: "마지막 CHORUS" }, "added")).toEqual([marked]);
    expect(filterTracks(input, { ...emptyFilters, query: "summer 마지막" }, "added")).toEqual([marked]);
    expect(filterTracks(input, { ...emptyFilters, query: "dawn 마지막" }, "added")).toEqual([]);
  });
  it("combines source, genre, and inclusive BPM ranges", () => {
    expect(
      filterTracks(
        tracks,
        {
          ...emptyFilters,
          source: "url",
          genre: "Electronic",
          minBpm: "128",
          maxBpm: "128",
        },
        "added",
      ).map((t) => t.id),
    ).toEqual(["2"]);
    expect(
      filterTracks(
        tracks,
        { ...emptyFilters, minBpm: "90", maxBpm: "100" },
        "added",
      ).map((t) => t.id),
    ).toEqual(["1"]);
  });
  it("excludes unknown BPM from numeric filters and can find unknown values", () => {
    expect(
      filterTracks(tracks, { ...emptyFilters, unknownBpm: true }, "added").map(
        (t) => t.id,
      ),
    ).toEqual(["3"]);
    expect(
      filterTracks(tracks, { ...emptyFilters, minBpm: "1" }, "added"),
    ).toHaveLength(2);
    expect(filterTracks(tracks, emptyFilters, "bpm").map((t) => t.id)).toEqual([
      "1",
      "2",
      "3",
    ]);
  });
  it("does not mutate the source collection when sorting", () => {
    expect(
      filterTracks(tracks, emptyFilters, "added").map((t) => t.id),
    ).toEqual(["3", "2", "1"]);
    expect(tracks.map((t) => t.id)).toEqual(["1", "2", "3"]);
  });
  it("handles missing durations and unsupported files", () => {
    expect(formatTime(125.9)).toBe("2:05");
    expect(formatTime(Infinity)).toBe("0:00");
    expect(isAudioFile({ name: "song.FLAC", type: "" } as File)).toBe(true);
    expect(isAudioFile({ name: "cover.jpg", type: "image/jpeg" } as File)).toBe(
      false,
    );
  });
});

describe("play count sorting", () => {
  it("sorts most played first and treats legacy tracks as zero", () => {
    const library = [
      base,
      { ...base, id: "played", playCount: 4 },
      { ...base, id: "twice", playCount: 2 },
    ];
    expect(
      filterTracks(library, emptyFilters, "plays").map((track) => track.id),
    ).toEqual(["played", "twice", "1"]);
  });
  it("keeps recent additions first when counts tie", () => {
    expect(
      filterTracks(tracks, emptyFilters, "plays").map((track) => track.id),
    ).toEqual(["3", "2", "1"]);
  });
});

it("sorts recent listening by actual playback time rather than add time or count", () => {
  const input: Track[] = [
    { ...base, id: "older", lastPlayedAt: 100, addedAt: 900, playCount: 30 },
    { ...base, id: "latest", lastPlayedAt: 300, addedAt: 1, playCount: 1 },
    { ...base, id: "never", lastPlayedAt: undefined, addedAt: 1000 },
  ];
  expect(
    filterTracks(input, emptyFilters, "played").map((track) => track.id),
  ).toEqual(["latest", "older", "never"]);
  expect(input[0].id).toBe("older");
});
