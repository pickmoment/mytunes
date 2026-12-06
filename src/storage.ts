import type { Playlist, Track } from "./types";
import { appendTracks, orderPlaylists, removeTracks } from "./playlists";
import { getPlayCount } from "./library";
import { changeTags } from "./tags";
import { enforceRecentLimit, mergePlayCounts } from "./listening-history";
let connection: Promise<IDBDatabase>;
function database(): Promise<IDBDatabase> {
  return (connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("mytunes-library", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("tracks", { keyPath: "id" });
      request.result.createObjectStore("playlists", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}
async function write(store: string, operation: (s: IDBObjectStore) => void) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    operation(tx.objectStore(store));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () =>
      reject(tx.error ?? new Error("저장 작업이 취소되었습니다."));
  });
}
async function read<T>(store: string): Promise<T[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store).objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function changePlaylist(
  id: string,
  change: (playlist: Playlist) => Playlist,
) {
  const db = await database();
  return new Promise<{ playlist: Playlist; changedCount: number }>(
    (resolve, reject) => {
      const tx = db.transaction("playlists", "readwrite");
      const store = tx.objectStore("playlists");
      const request = store.get(id);
      let result: { playlist: Playlist; changedCount: number };
      let missing = false;
      request.onsuccess = () => {
        const previous = request.result as Playlist | undefined;
        if (!previous) {
          missing = true;
          tx.abort();
          return;
        }
        const playlist = change(previous);
        result = {
          playlist,
          changedCount: Math.abs(
            playlist.trackIds.length - previous.trackIds.length,
          ),
        };
        store.put(playlist);
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () =>
        reject(
          missing ? new Error("플레이리스트를 찾을 수 없습니다.") : tx.error,
        );
    },
  );
}
async function updateTrack(
  id: string,
  change: (previous: Track | undefined) => Track | undefined,
): Promise<Track | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("tracks", "readwrite");
    const store = tx.objectStore("tracks");
    const request = store.get(id);
    let result: Track | undefined;
    request.onsuccess = () => {
      result = change(request.result);
      if (result) store.put(result);
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
async function savePlaylistOrder(ids: string[]): Promise<Playlist[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("playlists", "readwrite");
    const store = tx.objectStore("playlists");
    const request = store.getAll();
    let result: Playlist[] = [];
    request.onsuccess = () => {
      const current = orderPlaylists(request.result);
      const byId = new Map(current.map((playlist) => [playlist.id, playlist]));
      const ordered = [...new Set(ids)]
        .map((id) => byId.get(id))
        .filter((playlist): playlist is Playlist => !!playlist);
      const requested = new Set(ids);
      result = [
        ...ordered,
        ...current.filter((playlist) => !requested.has(playlist.id)),
      ].map((playlist, order) => ({ ...playlist, order }));
      result.forEach((playlist) => store.put(playlist));
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
async function loadPlaylists(): Promise<Playlist[]> {
  const playlists = orderPlaylists(await read<Playlist>("playlists"));
  return playlists.some((playlist) => !Number.isFinite(playlist.order))
    ? savePlaylistOrder(playlists.map((playlist) => playlist.id))
    : playlists;
}
async function changeListeningHistory(change: (tracks: Track[]) => Track[]) {
  const db = await database();
  return new Promise<Track[]>((resolve, reject) => {
    const tx = db.transaction("tracks", "readwrite");
    const store = tx.objectStore("tracks");
    const request = store.getAll();
    let result: Track[] = [];
    request.onsuccess = () => {
      const previous = request.result as Track[];
      result = enforceRecentLimit(change(previous));
      const byId = new Map(previous.map((track) => [track.id, track]));
      for (const track of result)
        if (track !== byId.get(track.id)) store.put(track);
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
export const storage = {
  tracks: () => changeListeningHistory((tracks) => tracks),
  playlists: loadPlaylists,
  saveTrack: async (track: Track): Promise<Track> =>
    (await updateTrack(track.id, (previous) => ({
      ...track,
      ...mergePlayCounts(track, previous ?? {}),
      recentRemovedAt: previous
        ? previous.recentRemovedAt
        : track.recentRemovedAt,
      lastPlayedAt:
        Math.max(track.lastPlayedAt || 0, previous?.lastPlayedAt || 0) ||
        undefined,
    })))!,
  recordPlay: (id: string) =>
    changeListeningHistory((tracks) =>
      tracks.map((previous) =>
        previous.id === id
          ? {
              ...previous,
              playCount: getPlayCount(previous) + 1,
              lastPlayedAt: Date.now(),
              recentRemovedAt: undefined,
            }
          : previous,
      ),
    ),
  removeRecent: (ids: string[]) => {
    const selected = new Set(ids);
    return changeListeningHistory((tracks) =>
      tracks.map((track) =>
        selected.has(track.id)
          ? { ...track, recentRemovedAt: track.lastPlayedAt || 0 }
          : track,
      ),
    );
  },
  resetPlayCounts: (ids: string[]) => {
    const selected = new Set(ids);
    return changeListeningHistory((tracks) =>
      tracks.map((track) =>
        selected.has(track.id)
          ? {
              ...track,
              playCount: 0,
              playCountResetAt: Math.max(
                Date.now(),
                (track.playCountResetAt || 0) + 1,
              ),
            }
          : track,
      ),
    );
  },
  updateTags: (id: string, tags: string[], action: "add" | "remove") =>
    updateTrack(id, (previous) =>
      previous
        ? { ...previous, tags: changeTags(previous.tags, tags, action) }
        : undefined,
    ),
  savePlaylist: (playlist: Playlist) =>
    write("playlists", (s) => s.put(playlist)),
  deleteTrack: (id: string) => write("tracks", (s) => s.delete(id)),
  deletePlaylist: (id: string) => write("playlists", (s) => s.delete(id)),
  addToPlaylist: (id: string, ids: string[]) =>
    changePlaylist(id, (playlist) => appendTracks(playlist, ids)),
  removeFromPlaylist: (id: string, ids: string[]) =>
    changePlaylist(id, (playlist) => removeTracks(playlist, ids)),
  renamePlaylist: (id: string, name: string) =>
    changePlaylist(id, (playlist) => ({ ...playlist, name: name.trim() })),
  savePlaylistOrder,
};
