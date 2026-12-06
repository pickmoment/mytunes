import { describe, expect, it } from "vitest";
import { normalizeTags, changeTags } from "./tags";
import { emptyFilters, filterTracks } from "./library";
import type { Track } from "./types";
describe("personal music tags", () => {
  it("normalizes whitespace, hashtags and Korean while deduplicating case", () => {
    expect(normalizeTags(" #Drive, drive; 비  오는 날\n,잔잔한, ")).toEqual([
      "Drive",
      "비 오는 날",
      "잔잔한",
    ]);
    expect(normalizeTags(["일요일".normalize("NFD"), "일요일"])).toEqual([
      "일요일",
    ]);
  });
  it("adds without replacing other tags and removes only matching tags", () => {
    expect(changeTags(["Jazz", "드라이브"], ["jazz", "운동"], "add")).toEqual([
      "Jazz",
      "드라이브",
      "운동",
    ]);
    expect(changeTags(["Jazz", "드라이브"], ["JAZZ"], "remove")).toEqual([
      "드라이브",
    ]);
  });
  it("filters with AND across tags and includes tags in search", () => {
    const base: Track = {
      id: "a",
      title: "Song",
      artist: "Artist",
      album: "",
      genre: "Jazz",
      duration: 1,
      source: "local",
      format: "MP3",
      size: 0,
      favorite: false,
      addedAt: 1,
      analysis: "done",
      tags: ["Drive", "잔잔한"],
    };
    const tracks = [
      base,
      { ...base, id: "b", tags: ["Drive"] },
      { ...base, id: "c", tags: undefined },
    ];
    expect(
      filterTracks(
        tracks,
        { ...emptyFilters, tags: ["drive", "잔잔한"] },
        "added",
      ).map((track) => track.id),
    ).toEqual(["a"]);
    expect(
      filterTracks(tracks, { ...emptyFilters, query: "#Drive" }, "added"),
    ).toHaveLength(2);
  });
});
