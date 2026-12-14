import { IDBFactory, IDBDatabase, IDBObjectStore } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "./types";

const song = (id = "song"): Track => ({
  id,
  title: "Original",
  artist: "Artist",
  album: "Album",
  genre: "Jazz",
  duration: 90,
  source: "local",
  blob: new Blob(["original audio"]),
  format: "MP3",
  size: 14,
  favorite: false,
  addedAt: 1,
  analysis: "pending",
  initialInfo: {
    title: "Original",
    artist: "Artist",
    album: "Album",
    genre: "Jazz",
    analysis: "pending",
  },
});
let storage: typeof import("./storage").storage;
beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("indexedDB", new IDBFactory());
  storage = (await import("./storage")).storage;
});

it("commits track details together and leaves them intact if marker or segment validation fails", async () => {
  const video = { ...song(), source: "youtube" as const, url: "https://youtu.be/M7lc1UVf-VE" };
  const markers = [{ id: "cue", time: 5, title: "First" }];
  const youtubeSegments = [{ title: "First", start: 5, end: 20 }];
  await storage.addTrack(video);
  await storage.saveTrackDetails(video.id, { title: "Mix", markers, youtubeSegments });
  await expect(storage.saveTrackDetails(video.id, { title: "Invalid marker", markers: [{ id: "bad", time: 100 }], youtubeSegments: [] })).rejects.toThrow();
  await expect(storage.saveTrackDetails(video.id, { title: "Invalid segment", markers: [], youtubeSegments: [{ title: "Too long", start: 5, end: 100 }] })).rejects.toThrow();
  expect((await storage.tracks())[0]).toMatchObject({ title: "Mix", markers, youtubeSegments });
  await storage.saveTrackDetails(video.id, { markers: [], youtubeSegments: [] });
  expect((await storage.tracks())[0]).toMatchObject({ title: "Mix", markers: [], youtubeSegments: [] });
});

describe("track transactions", () => {
  it("retains independent changes when metadata, favorite, lyrics and analysis overlap", async () => {
    await storage.addTrack(song());
    await Promise.all([
      storage.patchTrack("song", {
        title: "Edited",
        tags: ["Walk"],
        bpm: 135,
        bpmSource: "manual",
      }),
      storage.toggleFavorite("song"),
      storage.patchTrack("song", {
        lyrics: { text: "Lyrics", lines: [] },
        lyricsStatus: "found",
      }),
      storage.completeAnalysis("song", {
        duration: 91,
        bpm: 110,
        bpmSource: "analysis",
        analysis: "done",
      }),
      storage.recordPlay("song"),
    ]);
    expect((await storage.tracks())[0]).toMatchObject({
      title: "Edited",
      tags: ["Walk"],
      favorite: true,
      bpm: 135,
      bpmSource: "manual",
      duration: 91,
      playCount: 1,
      lyrics: { text: "Lyrics" },
      initialInfo: { title: "Original", bpm: 110, bpmSource: "analysis" },
    });
  });

  it("does not resurrect a track when pending work finishes after deletion", async () => {
    await storage.addTrack(song());
    await storage.deleteTrack("song");
    expect(
      await storage.patchTrack("song", { title: "Late edit" }),
    ).toBeUndefined();
    expect(
      await storage.completeAnalysis("song", {
        duration: 91,
        bpm: 110,
        analysis: "done",
      }),
    ).toBeUndefined();
    expect(await storage.toggleFavorite("song")).toBeUndefined();
    expect(await storage.tracks()).toEqual([]);
  });

  it("toggles the current stored favorite twice instead of reusing a stale snapshot", async () => {
    await storage.addTrack(song());
    await Promise.all([
      storage.toggleFavorite("song"),
      storage.toggleFavorite("song"),
    ]);
    expect((await storage.tracks())[0].favorite).toBe(false);
  });

  it("never replaces an existing track through insertion", async () => {
    await storage.addTrack(song());
    await expect(
      storage.addTrack({ ...song(), title: "Replacement" }),
    ).rejects.toBeTruthy();
    expect((await storage.tracks())[0].title).toBe("Original");
  });

  it("does not restore a play count reset when other fields are saved", async () => {
    await storage.addTrack({ ...song(), playCount: 20 });
    await Promise.all([
      storage.resetPlayCounts(["song"]),
      storage.patchTrack("song", { title: "Edited" }),
    ]);
    expect((await storage.tracks())[0]).toMatchObject({
      title: "Edited",
      playCount: 0,
    });
  });
});

function openDatabase(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("mytunes-library", version);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("tracks", { keyPath: "id" });
      request.result.createObjectStore("playlists", { keyPath: "id" });
    };
  });
}
async function rawRecords(store: string): Promise<Record<string, unknown>[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store);
    const request = tx.objectStore(store).getAll();
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}

describe("separate file and history stores", () => {
  it("migrates version 1 without losing files, metadata, history or playlists", async () => {
    const legacy = {
      ...song(),
      playCount: 12,
      playCountResetAt: 3,
      lastPlayedAt: 123,
      recentRemovedAt: 100,
    };
    const playlist = {
      id: "list",
      name: "Favorites",
      trackIds: [legacy.id],
      order: 0,
    };
    const db = await openDatabase(1);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["tracks", "playlists"], "readwrite");
      tx.objectStore("tracks").add(legacy);
      tx.objectStore("playlists").add(playlist);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    const [restored] = await storage.tracks();
    expect(restored).toMatchObject({
      title: legacy.title,
      playCount: 12,
      playCountResetAt: 3,
      lastPlayedAt: 123,
      recentRemovedAt: 100,
      initialInfo: legacy.initialInfo,
    });
    expect(restored.blob).toBeUndefined();
    expect(await (await storage.blob(legacy.id))?.text()).toBe(
      "original audio",
    );
    expect(await storage.playlists()).toEqual([playlist]);
    const [metadata] = await rawRecords("tracks");
    expect(metadata).not.toHaveProperty("blob");
    expect(metadata).not.toHaveProperty("playCount");
    expect(metadata).not.toHaveProperty("lastPlayedAt");
    expect(await rawRecords("listeningHistory")).toEqual([
      {
        id: "song",
        playCount: 12,
        playCountResetAt: 3,
        lastPlayedAt: 123,
        recentRemovedAt: 100,
      },
    ]);
  });

  it("reads and writes only the small history store for a play", async () => {
    await storage.addTrack(song());
    const spy = vi.spyOn(IDBDatabase.prototype, "transaction");
    try {
      const result = await storage.recordPlay("song");
      expect(spy.mock.calls.map((args) => args[0])).toEqual([
        "listeningHistory",
      ]);
      expect(result[0]).toMatchObject({ id: "song", playCount: 1 });
      expect(result[0]).not.toHaveProperty("title");
      expect(result[0]).not.toHaveProperty("blob");
    } finally {
      spy.mockRestore();
    }
  });

  it("retains the audio file through metadata changes and deletes all stores together", async () => {
    await storage.addTrack(song());
    await storage.patchTrack("song", { title: "Edited" });
    expect(await (await storage.blob("song"))?.text()).toBe("original audio");
    await storage.deleteTrack("song");
    expect(await storage.blob("song")).toBeUndefined();
    expect(await rawRecords("listeningHistory")).toEqual([]);
    expect(await storage.tracks()).toEqual([]);
  });

  it("preserves recent removal and count reset independently", async () => {
    await storage.addTrack(song());
    await storage.recordPlay("song");
    await storage.removeRecent(["song"]);
    const [removed] = await storage.tracks();
    expect(removed.recentRemovedAt).toBe(removed.lastPlayedAt);
    expect(removed.playCount).toBe(1);
    await storage.resetPlayCounts(["song"]);
    const [reset] = await storage.tracks();
    expect(reset.playCount).toBe(0);
    expect(reset.recentRemovedAt).toBe(removed.recentRemovedAt);
    await storage.recordPlay("song");
    const [played] = await storage.tracks();
    expect(played.playCount).toBe(1);
    expect(played.recentRemovedAt).toBeUndefined();
  });
});

describe("batch tag transactions", () => {
  it("deduplicates IDs, skips deleted songs and uses one metadata transaction", async () => {
    await storage.addTrack({ ...song("one"), tags: ["Walk"] });
    await storage.addTrack(song("two"));
    const spy = vi.spyOn(IDBDatabase.prototype, "transaction");
    try {
      expect(await storage.updateTags(["one", "two", "one", "deleted"], ["Drive"], "add")).toEqual([
        { id: "one", tags: ["Walk", "Drive"] },
        { id: "two", tags: ["Drive"] },
      ]);
      expect(spy.mock.calls.map((args) => args[0])).toEqual(["tracks"]);
    } finally {
      spy.mockRestore();
    }
    await storage.updateTags(["one", "two"], ["Drive"], "remove");
    expect((await storage.tracks()).map((track) => track.tags)).toEqual([["Walk"], []]);
  });

  it("rolls back every tag edit when the batch transaction aborts", async () => {
    await storage.addTrack(song("one"));
    await storage.addTrack(song("two"));
    const put = IDBObjectStore.prototype.put;
    let writes = 0;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, value, key) {
      const request = put.call(this, value, key);
      if (this.name === "tracks" && ++writes === 2) this.transaction.abort();
      return request;
    });
    try {
      await expect(storage.updateTags(["one", "two"], ["Drive"], "add")).rejects.toBeTruthy();
    } finally {
      spy.mockRestore();
    }
    expect((await storage.tracks()).map((track) => track.tags)).toEqual([undefined, undefined]);
  });

  it("retains independent metadata and history changes while a batch runs", async () => {
    await storage.addTrack(song());
    await Promise.all([
      storage.patchTrack("song", { title: "Edited" }),
      storage.updateTags(["song"], ["Drive"], "add"),
      storage.toggleFavorite("song"),
      storage.recordPlay("song"),
    ]);
    expect((await storage.tracks())[0]).toMatchObject({
      title: "Edited", tags: ["Drive"], favorite: true, playCount: 1,
    });
    expect(await (await storage.blob("song"))?.text()).toBe("original audio");
  });
});

it("identifies a missing playlist with a stable code", async () => {
  await expect(storage.addToPlaylist("deleted", ["song"])).rejects.toMatchObject({
    code: "playlist-not-found",
  });
});

it("saves segment batches atomically and rolls all new tracks back on a duplicate id", async () => {
  await storage.addTrack(song("existing"));
  await expect(storage.addTracks([{ ...song("segment"), source: "youtube", youtubeStart: 10, youtubeEnd: 20, blob: undefined }, song("existing")])).rejects.toThrow();
  expect((await storage.tracks()).map(track => track.id)).toEqual(["existing"]);
  await storage.addTracks([{ ...song("part-one"), source: "youtube", youtubeStart: 10, youtubeEnd: 20, blob: undefined }, { ...song("part-two"), source: "youtube", youtubeStart: 20, youtubeEnd: 30, blob: undefined }]);
  expect((await storage.tracks()).map(track => track.id).sort()).toEqual(["existing", "part-one", "part-two"]);
  expect(await storage.blob("part-one")).toBeUndefined();
});

it("persists source segment definitions and visibility without changing blobs or listening history", async () => {
  await storage.addTrack(song());
  const plan = [{title: "First part", start: 0, end: 10}];
  await storage.patchTrack("song", {youtubeSegments: plan});
  await storage.recordPlay("song");
  await storage.setTracksHidden(["song", "missing"], true);
  expect((await storage.tracks())[0]).toMatchObject({hidden: true, youtubeSegments: plan, playCount: 1, title: "Original"});
  expect(await storage.blob("song")).toBeInstanceOf(Blob);
  await storage.setTracksHidden(["song"], false);
  expect((await storage.tracks())[0]).toMatchObject({hidden: false, youtubeSegments: plan, playCount: 1});
});

it("deletes selected tracks, blobs, history and playlist references in one transaction", async () => {
  await storage.addTracks([song("one"), song("two"), song("keep")]);
  await storage.recordPlay("one");
  await storage.recordPlay("keep");
  await storage.savePlaylist({id: "mix", name: "Mix", trackIds: ["one", "keep", "two"]});
  await storage.savePlaylist({id: "other", name: "Other", trackIds: ["keep"]});
  await storage.deleteTracks(["one", "two", "one", "missing"]);
  expect((await storage.tracks()).map(track => track.id)).toEqual(["keep"]);
  expect(await storage.blob("one")).toBeUndefined();
  expect(await storage.blob("two")).toBeUndefined();
  expect(await storage.blob("keep")).toBeInstanceOf(Blob);
  const lists = await storage.playlists();
  expect(lists.find(list => list.id === "mix")?.trackIds).toEqual(["keep"]);
  expect(lists.find(list => list.id === "other")?.trackIds).toEqual(["keep"]);
  expect(await storage.recordPlay("one")).not.toEqual(expect.arrayContaining([expect.objectContaining({id: "one"})]));
});
it("rolls back an entire deletion batch when one deletion fails", async () => {
  await storage.addTracks([song("one"), song("two")]);
  await storage.savePlaylist({id: "mix", name: "Mix", trackIds: ["one", "two"]});
  const original = IDBObjectStore.prototype.delete;
  const fail = vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementation(function(this: IDBObjectStore, key) {
    if (this.name === "listeningHistory" && key === "two") throw new Error("Forced deletion failure");
    return original.call(this, key);
  });
  try { await expect(storage.deleteTracks(["one", "two"])).rejects.toThrow("Forced deletion failure"); }
  finally { fail.mockRestore(); }
  expect((await storage.tracks()).map(track => track.id).sort()).toEqual(["one", "two"]);
  expect(await storage.blob("one")).toBeInstanceOf(Blob);
  expect((await storage.playlists())[0].trackIds).toEqual(["one", "two"]);
});

it("persists unnamed markers across reads and keeps concurrent metadata and marker changes", async () => {
  await storage.addTrack(song());
  await Promise.all([
    storage.addMarker("song", 10), storage.addMarker("song", 20),
    storage.patchTrack("song", { title: "Edited during playback" }),
  ]);
  let saved = (await storage.tracks())[0];
  expect(saved.title).toBe("Edited during playback");
  expect(saved.markers?.map(marker => marker.time)).toEqual([10, 20]);
  expect(saved.markers?.every(marker => marker.title === undefined)).toBe(true);
  await storage.saveMarkers("song", [{ ...saved.markers![1], title: " Chorus " }]);
  saved = (await storage.tracks())[0];
  expect(saved.markers).toEqual([{ id: saved.markers![0].id, title: "Chorus", time: 20 }]);
  await expect(storage.addMarker("song", 20)).rejects.toThrow("같은 시점");
  await expect(storage.saveMarkers("song", [{ id: "bad", time: 100 }])).rejects.toThrow();
  expect((await storage.tracks())[0].markers).toEqual(saved.markers);
  await storage.saveMarkers("song", []);
  expect((await storage.tracks())[0].markers).toEqual([]);
  await storage.deleteTrack("song");
  expect(await storage.addMarker("song", 0)).toBeUndefined();
});

it("deletes and renames markers atomically without losing concurrent additions or metadata", async () => {
  await storage.addTrack({ ...song(), markers: [{ id: "a", time: 5 }, { id: "b", title: "Before", time: 15 }] });
  await Promise.all([
    storage.deleteMarker("song", "a"),
    storage.renameMarker("song", "b", " After "),
    storage.addMarker("song", 25),
    storage.patchTrack("song", { title: "Updated" }),
  ]);
  let saved = (await storage.tracks())[0];
  expect(saved.title).toBe("Updated");
  expect(saved.markers).toEqual([{ id: "b", title: "After", time: 15 }, expect.objectContaining({ time: 25 })]);
  await expect(storage.renameMarker("song", "b", "x".repeat(101))).rejects.toThrow("100자");
  expect((await storage.tracks())[0].markers).toEqual(saved.markers);
  await storage.renameMarker("song", "b", "");
  saved = (await storage.tracks())[0];
  expect(saved.markers?.[0].title).toBeUndefined();
  await storage.renameMarker("song", "a", "Deleted");
  expect((await storage.tracks())[0].markers).toHaveLength(2);
  await storage.deleteTrack("song");
  expect(await storage.deleteMarker("song", "b")).toBeUndefined();
});

// Plain stand-ins here verify IndexedDB transactions. Real browser handles are
// additionally checked in a browser because fake-indexeddb cannot clone them.
function linkedFile(id = "song") {
  return {
    id, folderId: "folder",
    directoryHandle: { kind: "directory", name: "Music" },
    fileHandle: { kind: "file", name: "song.mp3" },
  } as import("./local-files").LinkedAudioFile;
}
it("stores linked audio references atomically without copying audio and removes them with the song", async () => {
  const track = { ...song(), localFile: { folderId: "folder", folderName: "Music", path: "song.mp3" } };
  const saved = await storage.addLinkedTrack(track, linkedFile());
  expect(saved.blob).toBeUndefined();
  expect(saved.localFile).toEqual(track.localFile);
  expect(await rawRecords("audioBlobs")).toEqual([]);
  expect(await storage.linkedFiles()).toEqual([linkedFile()]);
  await storage.patchTrack(saved.id, { title: "Edited" });
  expect((await storage.tracks())[0].localFile).toEqual(track.localFile);
  await storage.deleteTrack(saved.id);
  expect(await storage.linkedFiles()).toEqual([]);
});
it("does not leave a file reference behind when a linked song insertion fails", async () => {
  await storage.addTrack(song());
  const track = { ...song(), localFile: { folderId: "folder", folderName: "Music", path: "song.mp3" } };
  await expect(storage.addLinkedTrack(track, linkedFile())).rejects.toBeDefined();
  expect(await storage.linkedFiles()).toEqual([]);
  expect(await (await storage.blob("song"))?.text()).toBe("original audio");
});
it("does not resurrect a deleted file reference during reconnection", async () => {
  const track = { ...song(), localFile: { folderId: "folder", folderName: "Music", path: "song.mp3" } };
  await storage.addLinkedTrack(track, linkedFile());
  await storage.deleteTrack(track.id);
  await storage.reconnectFile(linkedFile());
  expect(await storage.linkedFiles()).toEqual([]);
});
it("resolves existing linked songs with their stored path relative to the imported folder", async () => {
  const files = await import("./local-files");
  const read = vi.spyOn(files, "readLinkedAudio").mockResolvedValue(new Blob(["linked audio"]) as File);
  try {
    const track = { ...song(), localFile: { folderId: "folder", folderName: "Music", path: "앨범/라이브/song.mp3" } };
    // Existing audioFiles records have no path field; metadata supplies it.
    await storage.addLinkedTrack(track, linkedFile());
    expect(await (await storage.blob(track.id))?.text()).toBe("linked audio");
    expect(read).toHaveBeenCalledWith(linkedFile(), "앨범/라이브/song.mp3");
  } finally { read.mockRestore(); }
});
it("upgrades a version 2 library without moving or losing existing audio and history", async () => {
  const request = indexedDB.open("mytunes-library", 2);
  await new Promise<void>((resolve, reject) => {
    request.onupgradeneeded = () => {
      for (const name of ["tracks", "audioBlobs", "listeningHistory", "playlists"])
        request.result.createObjectStore(name, { keyPath: "id" });
    };
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  const db = request.result;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["tracks", "audioBlobs", "listeningHistory", "playlists"], "readwrite");
    const { blob, ...metadata } = song();
    tx.objectStore("tracks").put(metadata);
    tx.objectStore("audioBlobs").put({ id: "song", blob });
    tx.objectStore("listeningHistory").put({ id: "song", playCount: 22 });
    tx.objectStore("playlists").put({ id: "list", name: "Mine", trackIds: ["song"] });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
  expect((await storage.tracks())[0].playCount).toBe(22);
  expect(await (await storage.blob("song"))?.text()).toBe("original audio");
  expect((await storage.playlists())[0].trackIds).toEqual(["song"]);
  expect(await storage.linkedFiles()).toEqual([]);
});

it("keeps original media intact across packed metadata edits, tags and analysis", async () => {
  const original = {...song(), artwork: "original cover", lyrics: {text: "original lyrics", lines: []}};
  original.initialInfo = {...original.initialInfo, artwork: original.artwork, lyrics: original.lyrics} as Track["initialInfo"] & NonNullable<Track["initialInfo"]>;
  await storage.addTrack(original);
  const [packed] = await rawRecords("tracks");
  expect(packed.initialMediaRefs).toEqual({artwork: true, lyrics: true});
  expect((packed.initialInfo as Track["initialInfo"])?.artwork).toBeUndefined();
  await storage.updateTags([original.id], ["tag"], "add");
  await storage.completeAnalysis(original.id, {duration: 90, analysis: "done", bpm: 110, bpmSource: "analysis"});
  await storage.patchTrack(original.id, {artwork: "edited cover", lyrics: undefined});
  const [edited] = await storage.tracks();
  expect(edited.initialInfo).toMatchObject({artwork: "original cover", lyrics: original.lyrics});
  expect(edited.artwork).toBe("edited cover");
  expect(edited.lyrics).toBeUndefined();
  expect(edited.tags).toEqual(["tag"]);
  await storage.patchTrack(original.id, {artwork: edited.initialInfo!.artwork, lyrics: edited.initialInfo!.lyrics});
  expect((await rawRecords("tracks"))[0].initialMediaRefs).toEqual({artwork: true, lyrics: true});
});
async function putRawTrack(track: Track) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("tracks", "readwrite");
    const {blob: _blob, ...metadata} = track;
    tx.objectStore("tracks").put(metadata);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}
it("compacts existing duplicate media without deleting original audio or changing reset behavior", async () => {
  await storage.addTrack(song());
  const raw = {...song(), artwork: "legacy cover", initialInfo: {...song().initialInfo!, artwork: "legacy cover"}};
  await putRawTrack(raw);
  expect(await storage.compactTrackMedia()).toBe(1);
  expect(await storage.compactTrackMedia()).toBe(0);
  expect((await storage.tracks())[0].initialInfo?.artwork).toBe("legacy cover");
  expect(await (await storage.blob("song"))?.text()).toBe("original audio");
  expect(await storage.usage()).toMatchObject({savedAudioCount: 1, audioBytes: 14, linkedAudioCount: 0});
});
it("retries a quota failure only after duplicate media was successfully compacted", async () => {
  await storage.addTrack(song("legacy"));
  await putRawTrack({...song("legacy"), artwork: "legacy cover", initialInfo: {...song().initialInfo!, artwork: "legacy cover"}});
  const add = IDBObjectStore.prototype.add;
  let failed = false;
  const spy = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementation(function(this: IDBObjectStore, ...args: Parameters<IDBObjectStore["add"]>) {
    if (this.name === "tracks" && !failed) { failed = true; throw new DOMException("full", "QuotaExceededError"); }
    return add.apply(this, args);
  });
  try {
    expect((await storage.addTrack(song("new"))).id).toBe("new");
    expect((await storage.tracks()).map(track => track.id).sort()).toEqual(["legacy", "new"]);
    expect((await rawRecords("tracks")).find(track => track.id === "legacy")?.initialMediaRefs).toEqual({artwork: true});
  } finally { spy.mockRestore(); }
});
it("preserves request error names before the transaction finishes aborting", async () => {
  await storage.addTrack(song());
  await expect(storage.addTrack(song())).rejects.toMatchObject({name: "ConstraintError"});
});

it("opens an existing version 3 folder library without recreating its handle store", async () => {
  const request = indexedDB.open("mytunes-library", 3);
  await new Promise<void>((resolve, reject) => {
    request.onupgradeneeded = () => {
      for (const name of ["tracks", "audioBlobs", "audioFiles", "listeningHistory", "playlists"])
        request.result.createObjectStore(name, {keyPath: "id"});
    };
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  const db = request.result;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["tracks", "audioFiles", "listeningHistory"], "readwrite");
    const {blob: _blob, ...track} = song();
    tx.objectStore("tracks").put({...track, localFile: {folderId: "folder", folderName: "Music", path: "song.mp3"}});
    tx.objectStore("audioFiles").put(linkedFile());
    tx.objectStore("listeningHistory").put({id: "song", playCount: 8});
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
  expect((await storage.tracks())[0]).toMatchObject({playCount: 8, localFile: {folderId: "folder"}});
  expect(await storage.linkedFiles()).toEqual([linkedFile()]);
  expect(await storage.usage()).toEqual({audioBytes: 0, savedAudioCount: 0, linkedAudioCount: 1, trackCount: 1});
});
it("reports the original quota failure without repeated insertion attempts if nothing can be compacted", async () => {
  const original = IDBObjectStore.prototype.add;
  let attempts = 0;
  const spy = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementation(function(this: IDBObjectStore, ...args: Parameters<IDBObjectStore["add"]>) {
    if (this.name === "tracks") {attempts++;throw new DOMException("disk full", "QuotaExceededError");}
    return original.apply(this, args);
  });
  try {
    await expect(storage.addTrack(song())).rejects.toMatchObject({name: "QuotaExceededError"});
    expect(attempts).toBe(1);
    expect(await storage.tracks()).toEqual([]);
  } finally {spy.mockRestore();}
});
