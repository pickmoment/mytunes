// @vitest-environment happy-dom
import { act, useState, type FormEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePlaylistManager } from "./usePlaylistManager";
import Sidebar from "./Sidebar";
import { storage } from "./storage";
import { AppError } from "./app-errors";
import type { Playlist, Track } from "./types";

vi.mock("./storage", () => ({
  storage: {
    savePlaylistOrder: vi.fn(), addToPlaylist: vi.fn(), savePlaylist: vi.fn(),
  }
}));
const initial: Playlist[] = [
  { id: "a", name: "A", order: 0, trackIds: [] },
  { id: "b", name: "B", order: 1, trackIds: [] },
];
let root: Root;
let container: HTMLDivElement;
let manager: ReturnType<typeof usePlaylistManager>;
let lists: Playlist[];
const notify = vi.fn();
const closeModal = vi.fn();
const noop = () => { };
const tracksById = new Map<string, Track>([["song", { id: "song" } as Track]]);
function Harness() {
  const [playlists, setPlaylists] = useState(initial);
  const [view, changeView] = useState("library");
  const [, setSelectedTrackIds] = useState<string[]>([]);
  lists = playlists;
  manager = usePlaylistManager({
    playlists, setPlaylists, tracksById,
    setSelectedTrackIds, changeView, closeModal, onOpenComposer: noop,
    onOpenRename: noop, onDeleted: noop, notify,
  });
  return <Sidebar open={false} view={view} changeView={changeView} playlists={playlists}
    tracks={[...tracksById.values()]} ready recentCount={0} mutationBusy={manager.playlistWriteBusy}
    onCreatePlaylist={noop} openPlaylistRename={manager.openPlaylistRename}
    persistPlaylistMove={manager.persistPlaylistMove} onAbout={noop} themeName="" onAppearance={noop} />;
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root.render(<Harness />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
it("reveals the new playlist in the sidebar as soon as selected songs are saved", async () => {
  const scroll = vi.spyOn(HTMLElement.prototype, "scrollIntoView");
  await act(async () => manager.openPlaylistComposer(["song"]));
  await act(async () => {
    manager.setPlaylistMode("new");
    manager.setPlaylistName("New mix");
  });
  await act(async () => manager.savePlaylist({ preventDefault() {} } as FormEvent));

  const saved = vi.mocked(storage.savePlaylist).mock.calls[0][0];
  expect(saved.trackIds).toEqual(["song"]);
  const row = container.querySelector<HTMLElement>(".playlist-nav-row.active");
  expect(row?.dataset.playlistId).toBe(saved.id);
  expect(row?.querySelector(".nav-count")?.textContent).toBe("1");
  expect(scroll.mock.contexts.at(-1)).toBe(row);
});

it("rolls back a failed reorder and blocks overlapping writes until it finishes", async () => {
  let reject!: (error: Error) => void;
  vi.mocked(storage.savePlaylistOrder).mockReturnValue(new Promise((_, fail) => { reject = fail; }));
  let pending!: Promise<void>;
  await act(async () => { pending = manager.persistPlaylistMove("a", "b", true); });
  expect(lists.map((list) => list.id)).toEqual(["b", "a"]);
  expect(manager.playlistWriteBusy.current).toBe(true);
  await act(async () => { await manager.persistPlaylistMove("b", "a", true); });
  expect(storage.savePlaylistOrder).toHaveBeenCalledOnce();
  await act(async () => { reject(new Error("disk full")); await pending; });
  expect(lists).toEqual(initial);
  expect(manager.playlistWriteBusy.current).toBe(false);
});
it("keeps completed destinations after a partial failure and retries safely", async () => {
  await act(async () => manager.openPlaylistComposer(["song", "song", "deleted"]));
  await act(async () => manager.setPlaylistDestinations(["a", "b"]));
  vi.mocked(storage.addToPlaylist)
    .mockResolvedValueOnce({ playlist: { ...initial[0], trackIds: ["song"] }, changedCount: 1 })
    .mockRejectedValueOnce(new Error("disk full"));
  await act(async () => manager.addToPlaylists());
  expect(lists[0].trackIds).toEqual(["song"]);
  expect(lists[1].trackIds).toEqual([]);
  expect(closeModal).not.toHaveBeenCalled();
  expect(manager.playlistSaving).toBe(false);
  expect(storage.addToPlaylist).toHaveBeenNthCalledWith(1, "a", ["song"]);
  vi.mocked(storage.addToPlaylist)
    .mockResolvedValueOnce({ playlist: lists[0], changedCount: 0 })
    .mockResolvedValueOnce({ playlist: { ...initial[1], trackIds: ["song"] }, changedCount: 1 });
  await act(async () => manager.addToPlaylists());
  expect(lists.map((list) => list.trackIds)).toEqual([["song"], ["song"]]);
  expect(closeModal).toHaveBeenCalledOnce();
});

it("reports a missing playlist by code even when its display message changes", async () => {
  await act(async () => manager.openPlaylistComposer(["song"]));
  await act(async () => manager.setPlaylistDestinations(["a"]));
  vi.mocked(storage.addToPlaylist).mockRejectedValueOnce(new AppError("playlist-not-found", "삭제된 목록이에요."));
  await act(async () => manager.addToPlaylists());
  expect(notify).toHaveBeenLastCalledWith("삭제된 목록이에요.");
  expect(closeModal).not.toHaveBeenCalled();
});
