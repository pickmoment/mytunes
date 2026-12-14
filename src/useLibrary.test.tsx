// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLibrary, type Library } from "./useLibrary";
import { storage } from "./storage";
import type { Track } from "./types";

vi.mock("./storage", () => ({
  storage: {
    patchTrack: vi.fn(), saveTrackDetails: vi.fn(), setTracksHidden: vi.fn(), addTracks: vi.fn(), deleteTrack: vi.fn(), deleteTracks: vi.fn(), updateTags: vi.fn(), resetPlayCounts: vi.fn(),
  }
}));
const song: Track = {
  id: "one", title: "One", artist: "Artist", album: "", genre: "", duration: 12,
  source: "local", format: "WAV", size: 10, favorite: true,
  addedAt: 1, analysis: "done", playCount: 3,
};
let root: Root;
let library: Library;
const notify = vi.fn();
function Harness() { library = useLibrary(notify); return null; }
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Harness />));
  await act(async () => library.replaceTracks([song, { ...song, id: "two" }]));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
it("does not restore a deleted track when an earlier save resolves late", async () => {
  let finish!: (track: Track) => void;
  let pending!: Promise<boolean>;
  await act(async () => { pending = library.persistTrack(new Promise((resolve) => { finish = resolve; })); });
  await act(async () => library.deleteTrack("one"));
  await act(async () => { finish({ ...song, title: "Late result" }); expect(await pending).toBe(false); });
  expect(library.tracks.map((track) => track.id)).toEqual(["two"]);
  expect(library.tracksById.has("one")).toBe(false);
});

it("records only explicit metadata edits so they can be shared after reloading", async () => {
  const baseline = {title: "Source", artist: "Artist", album: "Album", genre: "Jazz", year: 2020, analysis: "done" as const};
  await act(async () => library.replaceTracks([{...song, ...baseline, initialInfo: baseline}]));
  vi.mocked(storage.patchTrack).mockImplementation(async (_id, patch) => ({...library.tracksRef.current[0], ...patch}));
  await act(async () => {await library.patchTrack("one", {title: "My title", album: "", year: undefined});});
  expect(library.tracks[0].userEdits).toEqual({title: "My title", album: "", year: null});
  await act(async () => {await library.patchTrack("one", {...baseline, initialInfo: baseline});});
  expect(library.tracks[0].userEdits).toEqual({});
});
it("preserves live metadata and reset counts when older history is applied", async () => {
  await act(async () => library.replaceTracks([{ ...song, title: "New title", playCount: 0, playCountResetAt: 20 }]));
  await act(async () => library.applyListeningHistory([{ id: "one", playCount: 8, playCountResetAt: 10, lastPlayedAt: 15 }]));
  expect(library.tracks[0]).toMatchObject({ title: "New title", playCount: 0, playCountResetAt: 20, favorite: true });
  expect(library.tracksRef.current).toBe(library.tracks);
});
it("keeps tags unchanged on a failed batch and releases history locks after a failure", async () => {
  vi.mocked(storage.updateTags)
    .mockRejectedValueOnce(new Error("quota"));
  await act(async () => {
    await expect(library.updateTags(["one", "two"], ["Drive"], "add")).rejects.toThrow("quota");
  });
  expect(library.tracksById.get("one")?.tags).toBeUndefined();
  expect(library.tracksById.get("two")?.tags).toBeUndefined();
  vi.mocked(storage.resetPlayCounts).mockRejectedValueOnce(new Error("quota"));
  await act(async () => { expect(await library.manageListeningHistory("reset", ["one"])).toBe(false); });
  expect(library.historySaving).toBe(false);
  vi.mocked(storage.resetPlayCounts).mockResolvedValueOnce([{ id: "one", playCount: 0, playCountResetAt: 30 }]);
  await act(async () => { expect(await library.manageListeningHistory("reset", ["one"])).toBe(true); });
  expect(library.tracksById.get("one")?.playCount).toBe(0);
});

it("applies a tag batch without overwriting newer metadata or restoring deleted songs", async () => {
  let finish!: (value: Pick<Track, "id" | "tags">[]) => void;
  let pending!: Promise<number>;
  vi.mocked(storage.updateTags).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  await act(async () => { pending = library.updateTags(["one", "two"], ["Drive"], "add"); });
  await act(async () => {
    library.replaceTracks([{ ...song, title: "Edited", playCount: 8 }]);
  });
  await act(async () => {
    finish([{ id: "one", tags: ["Drive"] }, { id: "two", tags: ["Drive"] }]);
    expect(await pending).toBe(1);
  });
  expect(library.tracks).toEqual([{ ...song, title: "Edited", playCount: 8, tags: ["Drive"] }]);
  expect(storage.updateTags).toHaveBeenCalledOnce();
});

it("generates saved video segments without changing the original visibility and skips existing ranges", async () => {
  const video: Track = { ...song, source: "youtube", url: "https://youtu.be/M7lc1UVf-VE", duration: 60, youtubeSegments: [{ title: "Part 1", start: 0, end: 10 }, { title: "Part 2", start: 10, end: 20 }] };
  await act(async () => library.replaceTracks([video]));
  vi.mocked(storage.addTracks).mockImplementation(async (tracks) => tracks);
  await act(async () => { expect(await library.addYouTubeSegments(video)).toBe(true); });
  expect(library.tracks).toHaveLength(3);
  expect(library.tracks[0]).toBe(video);
  expect(library.tracks[0].hidden).toBeUndefined();
  await act(async () => { expect(await library.addYouTubeSegments(video)).toBe(true); });
  expect(storage.addTracks).toHaveBeenCalledOnce();
  expect(library.tracks).toHaveLength(3);
});
it("keeps the library unchanged when saving video segments fails", async () => {
  const video: Track = { ...song, source: "youtube", url: "https://youtu.be/M7lc1UVf-VE", duration: 60, youtubeSegments: [{ title: "Part 1", start: 0, end: 10 }] };
  await act(async () => library.replaceTracks([video]));
  vi.mocked(storage.addTracks).mockRejectedValueOnce(new Error("Quota exceeded"));
  await act(async () => { expect(await library.addYouTubeSegments(video)).toBe(false); });
  expect(library.tracks).toEqual([video]);
});

it("persists track metadata, markers and the source segment plan without generating or hiding songs", async () => {
  const video: Track = {...song, source: "youtube", url: "https://youtu.be/M7lc1UVf-VE", duration: 60};
  await act(async () => library.replaceTracks([video]));
  vi.mocked(storage.saveTrackDetails).mockImplementation(async (_id, patch) => ({...video, ...patch}));
  const plan = [{title: "Saved part", start: 0, end: 10}];
  const markers = [{ id: "cue", time: 0, title: "Saved part" }];
  await act(async () => { expect(await library.saveTrackDetails(video.id, { title: "Edited mix", markers, youtubeSegments: plan })).toBe(true); });
  expect(library.tracks).toHaveLength(1);
  expect(library.tracks[0]).toMatchObject({ title: "Edited mix", markers, youtubeSegments: plan });
  expect(library.tracks[0].hidden).toBeUndefined();
  expect(storage.addTracks).not.toHaveBeenCalled();
  expect(storage.setTracksHidden).not.toHaveBeenCalled();
});
it("changes only visibility and does not restore deleted tracks after a delayed hide", async () => {
  let finish!: (value: Pick<Track, "id" | "hidden">[]) => void;
  vi.mocked(storage.setTracksHidden).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  let pending!: Promise<boolean>;
  await act(async () => { pending = library.setTracksHidden(["one", "two"], true); });
  await act(async () => library.replaceTracks([{...song, title: "New title", playCount: 10}]));
  await act(async () => { finish([{id: "one", hidden: true}, {id: "two", hidden: true}]); await pending; });
  expect(library.tracks).toEqual([{...song, title: "New title", playCount: 10, hidden: true}]);
});

it("removes a selected batch without losing tracks added while deletion was pending", async () => {
  let finish!: () => void;
  vi.mocked(storage.deleteTracks).mockReturnValue(new Promise(resolve => {finish = resolve;}));
  let pending!: Promise<void>;
  await act(async () => {pending = library.deleteTracks(["one", "two"]);});
  await act(async () => library.replaceTracks([...library.tracks, {...song, id: "new", title: "Newly imported"}]));
  await act(async () => {finish(); await pending;});
  expect(library.tracks.map(track => track.id)).toEqual(["new"]);
});
it("retains the selected library tracks after a failed deletion batch", async () => {
  vi.mocked(storage.deleteTracks).mockRejectedValueOnce(new Error("Transaction failed"));
  await act(async () => {await expect(library.deleteTracks(["one", "two"])).rejects.toThrow("Transaction failed");});
  expect(library.tracks.map(track => track.id)).toEqual(["one", "two"]);
});
