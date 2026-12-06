// @vitest-environment happy-dom
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useTrackDeletion } from "./useTrackDeletion";
import { useAppDialogs } from "./useAppDialogs";
import { useLibrary, type Library } from "./useLibrary";
import { storage } from "./storage";
import type { Playlist, Track } from "./types";

vi.mock("./storage", () => ({ storage: { deleteTracks: vi.fn() } }));
const song = (id: string): Track => ({
  id, title: id, artist: "Artist", album: "", genre: "", duration: 10,
  source: "local", format: "WAV", size: 10, favorite: false, addedAt: 1, analysis: "done",
});
let root: Root;
let library: Library;
let deletion: ReturnType<typeof useTrackDeletion>;
let dialogs: ReturnType<typeof useAppDialogs>;
let playlists: Playlist[];
let selected: string[];
let addPlaylist: (playlist: Playlist) => void;
let lock: { current: boolean };
const notify = vi.fn();
const removeFromQueue = vi.fn();
function Harness() {
  library = useLibrary(notify);
  dialogs = useAppDialogs();
  const [lists, setPlaylists] = useState<Playlist[]>([{ id: "list", name: "List", trackIds: ["one", "two"] }]);
  const [ids, setSelectedTrackIds] = useState(["one", "two"]);
  playlists = lists;
  selected = ids;
  addPlaylist = list => setPlaylists(previous => [...previous, list]);
  lock = useRef(false);
  deletion = useTrackDeletion({ library, playback: { removeFromQueue }, playlistWriteBusy: lock,
    setPlaylists, setSelectedTrackIds, closeDeletedTrack: dialogs.closeDeletedTrack, notify });
  return null;
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  history.replaceState(null, "", "/");
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Harness />));
  await act(async () => library.replaceTracks([song("one"), song("two")]));
});
afterEach(async () => {
  await act(async () => root.unmount());
  history.replaceState(null, "", "/");
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("deletes each target once and reconciles the latest library, playlists, selection and editor after saving", async () => {
  let finish!: () => void;
  vi.mocked(storage.deleteTracks).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await act(async () => {
    dialogs.setEditing(song("one"));
    deletion.requestDeleteTracks([song("one"), song("one")]);
  });
  let pending!: Promise<void>;
  await act(async () => { pending = deletion.confirmDeletion(); });
  expect(lock.current).toBe(true);
  await act(async () => {
    deletion.closeDeletion();
    deletion.requestDeleteTracks([song("two")]);
    await deletion.confirmDeletion();
    library.replaceTracks([...library.tracks, song("new")]);
    addPlaylist({ id: "new", name: "New", trackIds: ["one", "new"] });
  });
  expect(deletion.deleteTargets?.map(track => track.id)).toEqual(["one"]);
  expect(storage.deleteTracks).toHaveBeenCalledExactlyOnceWith(["one"]);
  expect(removeFromQueue).not.toHaveBeenCalled();
  await act(async () => { finish(); await pending; });
  expect(library.tracks.map(track => track.id)).toEqual(["two", "new"]);
  expect(playlists.map(list => list.trackIds)).toEqual([["two"], ["new"]]);
  expect(selected).toEqual(["two"]);
  expect(dialogs.editing).toBeNull();
  expect(deletion.deleteTargets).toBeNull();
  expect(removeFromQueue).toHaveBeenCalledExactlyOnceWith("one");
  expect(lock.current).toBe(false);
});

it("retains targets, queue, playlists, selection and editor on failure, then permits retry", async () => {
  vi.mocked(storage.deleteTracks).mockRejectedValueOnce(new Error("quota"));
  await act(async () => { dialogs.setEditing(song("one")); deletion.requestDeleteTracks([song("one")]); });
  await act(async () => deletion.confirmDeletion());
  expect(deletion.deletionError).toContain("삭제하지 못했습니다");
  expect(deletion.deleting).toBe(false);
  expect(lock.current).toBe(false);
  expect(library.tracks).toHaveLength(2);
  expect(playlists[0].trackIds).toEqual(["one", "two"]);
  expect(selected).toEqual(["one", "two"]);
  expect(dialogs.editing?.id).toBe("one");
  expect(removeFromQueue).not.toHaveBeenCalled();
  await act(async () => deletion.confirmDeletion());
  expect(deletion.deleteTargets).toBeNull();
  expect(deletion.deletionError).toBe("");
});

it("waits for playlist writes and permits cancellation before confirmation", async () => {
  await act(async () => deletion.requestDeleteTracks([song("one")]));
  lock.current = true;
  await act(async () => deletion.confirmDeletion());
  expect(storage.deleteTracks).not.toHaveBeenCalled();
  expect(lock.current).toBe(true);
  expect(deletion.deleteTargets).toHaveLength(1);
  await act(async () => deletion.closeDeletion());
  lock.current = false;
  await act(async () => deletion.confirmDeletion());
  expect(storage.deleteTracks).not.toHaveBeenCalled();
});
