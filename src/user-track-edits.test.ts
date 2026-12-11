import { expect, it } from "vitest";
import { createYouTubeTrack } from "./youtube";
import { applyUserEdits, recordUserEdits, userTrackEdits } from "./user-track-edits";

const original = createYouTubeTrack("M7lc1UVf-VE", "", {title: "Original title", artist: "Original artist", artwork: "https://example.com/cover.jpg"});

it("shares only edits relative to source metadata, including explicit removals", () => {
  expect(userTrackEdits(original)).toEqual({});
  const track = {...original, title: "My title", genre: "Jazz", bpm: 101, bpmSource: "manual" as const};
  expect(userTrackEdits(track)).toEqual({title: "My title", genre: "Jazz", bpm: 101});
  const edits = recordUserEdits({...original, initialInfo: {...original.initialInfo!, album: "Source album", year: 2020}}, {album: "", year: undefined});
  expect(edits).toMatchObject({album: "", year: null});
  const applied = applyUserEdits({...original, album: "New source album", year: 2026}, edits);
  expect(applied.album).toBe("");
  expect(applied.year).toBeUndefined();
  expect(applied.initialInfo).toEqual(original.initialInfo);
});

it("keeps user edits explicit when the source baseline is unavailable, and removes edits after source reset", () => {
  const unknown = {...original, initialInfo: undefined};
  expect(recordUserEdits(unknown, {title: unknown.title, album: ""})).toEqual({});
  expect(recordUserEdits(unknown, {title: "Edited"})).toEqual({title: "Edited"});
  const edited = applyUserEdits(original, {title: "Edited", bpm: 99});
  expect(recordUserEdits(edited, {...original.initialInfo!, initialInfo: original.initialInfo})).toEqual({});
});
