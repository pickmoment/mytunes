// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLibraryView, type LibraryView } from "./useLibraryView";
import { emptyFilters } from "./library";
import type { Track } from "./types";

const initialTracks: Track[] = [
  { id: "one", title: "Morning", favorite: true, addedAt: 1, lastPlayedAt: 20, tags: ["Walk"] },
  { id: "two", title: "Evening", favorite: false, addedAt: 2, lastPlayedAt: 30, tags: ["Drive"] },
].map((track) => ({ artist: "Artist", album: "", genre: "", duration: 10,
  source: "local", format: "WAV", size: 10, analysis: "done", ...track }));
let tracks = initialTracks;
let tracksById = new Map(tracks.map((track) => [track.id, track]));
const playlists = [{ id: "list", name: "My list", trackIds: ["missing", "two", "one"] }];
let root: Root;
let view: LibraryView;
function Harness() {
  view = useLibraryView(tracks, tracksById, playlists);
  return null;
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  tracks = initialTracks;
  tracksById = new Map(tracks.map(track => [track.id, track]));
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Harness />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
it("keeps hidden selections when toggling all visible search results", async () => {
  await act(async () => view.toggleTrackSelection("one"));
  await act(async () => view.updateFilter("query", "Evening"));
  expect(view.hasHiddenSelection).toBe(true);
  expect(view.allVisibleSelected).toBe(false);
  await act(async () => view.toggleVisibleSelection());
  expect(view.selectedTrackIds).toEqual(["one", "two"]);
  expect(view.allVisibleSelected).toBe(true);
  await act(async () => view.toggleVisibleSelection());
  expect(view.selectedTrackIds).toEqual(["one"]);
});
it("toggles order, restores defaults when changing criteria and resets order on navigation", async () => {
  expect(view.sortDirection).toBe("desc");
  await act(async () => view.setSortDirection("asc"));
  expect(view.results.map(track => track.id)).toEqual(["one", "two"]);
  await act(async () => view.setSort("title"));
  expect(view.sortDirection).toBe("asc");
  expect(view.results.map(track => track.id)).toEqual(["two", "one"]);
  await act(async () => view.setSortDirection("desc"));
  expect(view.results.map(track => track.id)).toEqual(["one", "two"]);
  await act(async () => view.setSort("title"));
  expect(view.sortDirection).toBe("desc");
  await act(async () => view.setSort("added"));
  expect(view.sortDirection).toBe("desc");
  await act(async () => view.setSortDirection("asc"));
  await act(async () => view.changeView("library"));
  expect(view.sortDirection).toBe("desc");
});
it("resets filters and selections on navigation and uses recent playback order", async () => {
  await act(async () => {
    view.updateFilter("query", "Morning");
    view.updateFilter("tags", ["Walk"]);
    view.toggleTrackSelection("one");
  });
  await act(async () => view.changeView("recent"));
  expect(view.filters).toEqual(emptyFilters);
  expect(view.selectedTracks).toEqual([]);
  expect(view.sort).toBe("played");
  expect(view.results.map((track) => track.id)).toEqual(["two", "one"]);
  await act(async () => view.changeView("favorites"));
  expect(view.sort).toBe("added");
  expect(view.results.map((track) => track.id)).toEqual(["one"]);
  await act(async () => view.changeView("list"));
  expect(view.title).toBe("My list");
  expect(view.baseTracks.map((track) => track.id)).toEqual(["two", "one"]);
});
it("can clear filters while retaining the query and selected tag choices", async () => {
  await act(async () => {
    view.updateFilter("query", "Morning");
    view.updateFilter("tags", ["Unknown"]);
  });
  expect(view.availableTags).toContain("Unknown");
  await act(async () => view.resetFilters(true));
  expect(view.filters).toEqual({ ...emptyFilters, query: "Morning" });
  await act(async () => view.resetFilters());
  expect(view.filters).toEqual(emptyFilters);
});

it("excludes hidden tracks from normal collections, search, favorites, recents and playlists, and can list them separately", async () => {
  tracks = [initialTracks[0], {...initialTracks[1], hidden: true, favorite: true}];
  tracksById = new Map(tracks.map(track => [track.id, track]));
  await act(async () => root.render(<Harness />));
  expect(view.results.map(track => track.id)).toEqual(["one"]);
  for (const name of ["favorites", "recent", "list"]) {
    await act(async () => view.changeView(name));
    expect(view.results.map(track => track.id)).toEqual(["one"]);
  }
  await act(async () => view.changeView("hidden"));
  expect(view.title).toBe("숨긴 음악");
  expect(view.results.map(track => track.id)).toEqual(["two"]);
});
