import { expect, it } from "vitest";
import { packStoredTrack, unpackStoredTrack } from "./stored-track";
import { captureTrackInfo } from "./track-info";
import type { Track } from "./types";

function song(): Track {
  const track: Track = {id: "song", title: "Title", artist: "Artist", album: "", genre: "", source: "local", format: "MP3", size: 1, duration: 1, favorite: false, addedAt: 1, analysis: "done", artwork: "data:image/jpeg;base64," + "A".repeat(100000), lyrics: {text: "가사", lines: [{time: 1, text: "가사"}]}};
  return {...track, initialInfo: captureTrackInfo(track)};
}
it("stores equal original/current media once and round-trips without changing reset information", () => {
  const track = song();
  // IndexedDB clones equal lyric objects independently in legacy records.
  track.initialInfo!.lyrics = structuredClone(track.lyrics);
  const packed = packStoredTrack(track);
  expect(packed.initialInfo?.artwork).toBeUndefined();
  expect(packed.initialInfo?.lyrics).toBeUndefined();
  expect(packed.initialMediaRefs).toEqual({artwork: true, lyrics: true});
  expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(track).length * 0.6);
  expect(unpackStoredTrack(structuredClone(packed))).toEqual(track);
  expect(track.initialInfo?.artwork).toBe(track.artwork);
});
it("retains distinct or removed originals when current media is edited or cleared", () => {
  const original = song();
  for (const patch of [{artwork: "different", lyrics: {text: "새 가사", lines: []}}, {artwork: undefined, lyrics: undefined}]) {
    const edited = {...unpackStoredTrack(packStoredTrack(original)), ...patch};
    const packed = packStoredTrack(edited);
    expect(packed.initialMediaRefs).toBeUndefined();
    expect(unpackStoredTrack(structuredClone(packed))).toEqual(edited);
    expect(unpackStoredTrack(packed).initialInfo).toEqual(original.initialInfo);
  }
});
it("preserves the absence of original media instead of treating later user media as original", () => {
  const track = song();
  track.initialInfo!.artwork = undefined;
  track.initialInfo!.lyrics = undefined;
  expect(unpackStoredTrack(packStoredTrack(track)).initialInfo).toEqual(track.initialInfo);
  expect(packStoredTrack(track).initialMediaRefs).toBeUndefined();
});
