import { describe, expect, it } from "vitest";
import { appendTracks, removeTracks } from "./playlists";
const playlist = { id: "list", name: "My playlist", trackIds: ["a", "b"] };
describe("incremental playlist editing", () => {
  it("adds tracks in order and skips duplicates in both the old list and request", () => {
    expect(appendTracks(playlist, ["b", "c", "c", "d", "a"]).trackIds).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(playlist.trackIds).toEqual(["a", "b"]);
  });
  it("supports empty playlists and adding a single song later", () => {
    expect(appendTracks({ ...playlist, trackIds: [] }, ["a"]).trackIds).toEqual(
      ["a"],
    );
  });
  it("removes only chosen tracks from a playlist and leaves the original untouched", () => {
    expect(removeTracks(playlist, ["a", "missing"]).trackIds).toEqual(["b"]);
    expect(playlist.trackIds).toEqual(["a", "b"]);
  });
  it("can remove all songs and keep the playlist itself", () => {
    expect(removeTracks(playlist, ["a", "b"])).toEqual({
      ...playlist,
      trackIds: [],
    });
  });
});

describe("playlist sidebar order", () => {
  const lists = ["a", "b", "c"].map((id, order) => ({
    id,
    name: id,
    trackIds: [id],
    order,
  }));
  it("moves a playlist after another while preserving names and songs", async () => {
    const { movePlaylist } = await import("./playlists");
    const result = movePlaylist(lists, "a", "c", true);
    expect(result.map((list) => list.id)).toEqual(["b", "c", "a"]);
    expect(result.map((list) => list.order)).toEqual([0, 1, 2]);
    expect(result[2].trackIds).toEqual(["a"]);
    expect(lists.map((list) => list.id)).toEqual(["a", "b", "c"]);
  });
  it("supports upward moves and ignores missing or identical targets", async () => {
    const { movePlaylist } = await import("./playlists");
    expect(movePlaylist(lists, "c", "a", false).map((list) => list.id)).toEqual(
      ["c", "a", "b"],
    );
    expect(movePlaylist(lists, "a", "a", false)).toBe(lists);
    expect(movePlaylist(lists, "missing", "a", false)).toBe(lists);
  });
  it("restores saved order instead of UUID order and keeps legacy entries stable", async () => {
    const { orderPlaylists } = await import("./playlists");
    expect(
      orderPlaylists([lists[2], lists[0], lists[1]]).map((list) => list.id),
    ).toEqual(["a", "b", "c"]);
    expect(
      orderPlaylists([
        { ...lists[1], order: undefined },
        { ...lists[0], order: undefined },
      ]).map((list) => list.id),
    ).toEqual(["b", "a"]);
  });
});
