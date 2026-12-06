import { describe, expect, it } from "vitest";
import type { Track } from "./types";
import { captureTrackInfo, restoreTrackInfo } from "./track-info";

const original: Track = {
  id: "song",
  title: "Original",
  artist: "Artist",
  album: "Album",
  genre: "Jazz",
  year: 2020,
  bpm: 108,
  bpmSource: "analysis",
  analysis: "done",
  duration: 90,
  source: "local",
  format: "MP3",
  size: 1000,
  favorite: true,
  addedAt: 1,
  playCount: 7,
  tags: ["산책"],
  lyrics: { text: "가사", lines: [] },
};
describe("initial track information", () => {
  it("restores analyzed metadata while retaining library activity and annotations", () => {
    const initialInfo = captureTrackInfo(original);
    const edited: Track = {
      ...original,
      title: "Edited",
      artist: "Someone",
      album: "",
      genre: "Rock",
      year: 2025,
      bpm: 190,
      bpmSource: "manual",
    };
    const restored = restoreTrackInfo(edited, initialInfo);
    expect(captureTrackInfo(restored)).toEqual(initialInfo);
    expect(restored.bpmSource).toBe("analysis");
    expect(restored.playCount).toBe(7);
    expect(restored.favorite).toBe(true);
    expect(restored.tags).toEqual(["산책"]);
    expect(restored.lyrics).toEqual(original.lyrics);
    expect(restored.id).toBe("song");
    expect(edited.title).toBe("Edited");
  });
  it("clears manually added values that were absent in the first analysis", () => {
    const initialInfo = captureTrackInfo({
      ...original,
      bpm: undefined,
      bpmSource: undefined,
      year: undefined,
    });
    const restored = restoreTrackInfo(
      { ...original, bpm: 190, bpmSource: "manual", year: 2025 },
      initialInfo,
    );
    expect(restored.bpm).toBeUndefined();
    expect(restored.bpmSource).toBeUndefined();
    expect(restored.year).toBeUndefined();
  });
});
