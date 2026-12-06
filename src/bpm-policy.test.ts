import { describe, expect, it } from "vitest";
import { clearInvalidBpm, isPlausibleBpm, needsBpmRepair } from "./bpm-policy";
import type { Track } from "./types";
const track: Track = {
  id: "existing",
  title: "Saved song",
  artist: "Artist",
  album: "Album",
  genre: "Jazz",
  bpm: 19200,
  bpmSource: "tag",
  duration: 120,
  source: "local",
  blob: new Blob(["audio"]),
  format: "MP3",
  size: 5,
  favorite: true,
  addedAt: 1,
  analysis: "done",
};
describe("BPM metadata validation and stored-library repair", () => {
  it.each([40, 84, 120, 192, 240])("keeps plausible %s BPM tags", (value) => {
    expect(isPlausibleBpm(value)).toBe(true);
    const valid = { ...track, bpm: value };
    expect(clearInvalidBpm(valid)).toBe(valid);
  });
  it.each([19200, 24000, 0, -120, 39.99, 240.01, Infinity, NaN])(
    "discards %s without guessing a scale factor",
    (value) => {
      const repaired = clearInvalidBpm({ ...track, bpm: value });
      expect(repaired.bpm).toBeUndefined();
      expect(repaired.bpmSource).toBeUndefined();
      expect(repaired.analysis).toBe("pending");
      expect(repaired.bpmRepairPending).toBe(true);
      expect(repaired.id).toBe(track.id);
      expect(repaired.blob).toBe(track.blob);
      expect(repaired.favorite).toBe(true);
    },
  );
  it("also repairs legacy outliers without a source field", () => {
    expect(needsBpmRepair({ ...track, bpmSource: undefined })).toBe(true);
  });
  it("keeps explicit manual corrections", () => {
    const manual: Track = { ...track, bpm: 300, bpmSource: "manual" };
    expect(clearInvalidBpm(manual)).toBe(manual);
  });
  it("resumes an interrupted repair but does not repeatedly retry a failed repair", () => {
    const pending = clearInvalidBpm(track);
    expect(needsBpmRepair(pending)).toBe(true);
    expect(clearInvalidBpm(pending).note).toBe(pending.note);
    expect(
      needsBpmRepair({
        ...pending,
        bpmRepairPending: false,
        analysis: "unavailable",
      }),
    ).toBe(false);
    expect(
      needsBpmRepair({
        ...pending,
        bpm: 108,
        bpmSource: "analysis",
        bpmRepairPending: false,
        analysis: "done",
      }),
    ).toBe(false);
  });
});
