import { packStoredTrack, unpackStoredTrack, type StoredTrack } from "./stored-track";
import { isStorageQuotaError } from "./storage-errors";
import { readLinkedAudio, type LinkedAudioFile } from "./local-files";
import { addTrackMarker, normalizeMarkerTitle, validateMarkers } from "./markers";
import type { TrackMarker } from "./types";
import type { ListeningHistory, Playlist, Track } from "./types";
import { appendTracks, orderPlaylists, removeTracks } from "./playlists";
import { getPlayCount } from "./library";
import { changeTags } from "./tags";
import { enforceRecentLimit } from "./listening-history";
import { clearInvalidBpm } from "./bpm-policy";
import { AppError } from "./app-errors";
import { validateYouTubeSegments } from "./youtube-segments";
import {
  applyAnalysis,
  type AnalysisResult,
  type TrackDetailsPatch,
  type TrackPatch,
} from "./track-updates";
// Files, metadata and history have different access patterns. Keep large binary data
// out of metadata edits and read only the small history store when playback starts.
function splitTrack(track: Track) {
  const {
    blob,
    playCount,
    playCountResetAt,
    lastPlayedAt,
    recentRemovedAt,
    ...metadata
  } = track;
  return {
    metadata: packStoredTrack(metadata),
    history: {
      id: track.id,
      playCount,
      playCountResetAt,
      lastPlayedAt,
      recentRemovedAt,
    },
    blob,
  };
}
let connection: Promise<IDBDatabase> | undefined;
function database(): Promise<IDBDatabase> {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("mytunes-library", 4);
    let failed = false;
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (!db.objectStoreNames.contains("tracks"))
        db.createObjectStore("tracks", { keyPath: "id" });
      if (!db.objectStoreNames.contains("playlists"))
        db.createObjectStore("playlists", { keyPath: "id" });
      if (!db.objectStoreNames.contains("audioFiles"))
        db.createObjectStore("audioFiles", { keyPath: "id" });
      if (event.oldVersion >= 2) return;
      db.createObjectStore("audioBlobs", { keyPath: "id" });
      db.createObjectStore("listeningHistory", { keyPath: "id" });
      const tx = request.transaction!;
      // The versionchange transaction moves each legacy record atomically. If any
      // write fails, IndexedDB rolls back the schema and all original records.
      const cursor = tx.objectStore("tracks").openCursor();
      cursor.onsuccess = () => {
        const entry = cursor.result;
        if (!entry) return;
        const { metadata, history, blob } = splitTrack(entry.value as Track);
        if (blob) tx.objectStore("audioBlobs").put({ id: metadata.id, blob });
        tx.objectStore("listeningHistory").put(history);
        entry.update(metadata);
        entry.continue();
      };
    };
    request.onsuccess = () => {
      const db = request.result;
      if (failed) {
        db.close();
        return;
      }
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      resolve(db);
    };
    request.onblocked = () => {
      failed = true;
      reject(new Error("다른 탭의 mytunes를 닫은 뒤 새로고침해 주세요."));
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    connection = undefined;
    throw error;
  }));
}
function transactionError(tx: IDBTransaction, event?: Event) {
  // Request error events bubble before the transaction's default abort sets
  // tx.error. Preserve that original error (quota, clone, constraint, ...).
  const target = event?.target;
  return tx.error ?? (target && "error" in target ? target.error : undefined) ?? new Error("저장 작업을 완료하지 못했습니다.");
}
async function compactTrackMedia(): Promise<number> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("tracks", "readwrite");
    let changed = 0;
    const request = tx.objectStore("tracks").openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const previous = cursor.value as StoredTrack;
      const packed = packStoredTrack(unpackStoredTrack(previous));
      if (JSON.stringify(previous.initialMediaRefs) !== JSON.stringify(packed.initialMediaRefs)) {
        cursor.update(packed);
        changed++;
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve(changed);
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
async function retryAfterCompaction<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (!isStorageQuotaError(error)) throw error;
    // A smaller replacement can still fail on a completely full disk. Never
    // prevent reading the library or remove source audio to make room.
    let changed = 0;
    try { changed = await compactTrackMedia(); } catch { /* Report original failure. */ }
    if (!changed) throw error;
    return operation();
  }
}
async function usage() {
  const db = await database();
  return new Promise<{ audioBytes: number; savedAudioCount: number; linkedAudioCount: number; trackCount: number }>((resolve, reject) => {
    const tx = db.transaction(["tracks", "audioBlobs", "audioFiles"]);
    let audioBytes = 0, savedAudioCount = 0;
    const tracks = tx.objectStore("tracks").count();
    const linked = tx.objectStore("audioFiles").count();
    const request = tx.objectStore("audioBlobs").openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      audioBytes += cursor.value.blob?.size ?? 0;
      savedAudioCount++;
      cursor.continue();
    };
    tx.oncomplete = () => resolve({ audioBytes, savedAudioCount, linkedAudioCount: linked.result, trackCount: tracks.result });
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
async function addTracks(tracks: Track[], linkedFiles: LinkedAudioFile[] = []): Promise<Track[]> {
  const db = await database();
  const records = tracks.map(splitTrack);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["tracks", "audioBlobs", "audioFiles", "listeningHistory"], "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
    try {
      for (const file of linkedFiles) tx.objectStore("audioFiles").add(file);
      for (const { metadata, history, blob } of records) {
        tx.objectStore("tracks").add(metadata);
        tx.objectStore("listeningHistory").add(history);
        if (blob) tx.objectStore("audioBlobs").add({ id: metadata.id, blob });
      }
    } catch (error) { tx.abort(); reject(error); }
  });
  return records.map(({ metadata, history }) => ({ ...unpackStoredTrack(metadata), ...history }));
}
async function addTrack(track: Track): Promise<Track> {
  return (await addTracks([track]))[0];
}
async function addLinkedTrack(track: Track, file: LinkedAudioFile): Promise<Track> {
  if (track.source !== "local" || !track.localFile || track.id !== file.id || track.localFile.folderId !== file.folderId)
    throw new Error("폴더 연결 정보를 확인해 주세요.");
  return (await addTracks([{ ...track, blob: undefined }], [file]))[0];
}
async function reconnectFile(file: LinkedAudioFile): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["tracks", "audioFiles"], "readwrite");
    const request = tx.objectStore("tracks").get(file.id);
    request.onsuccess = () => {
      if (request.result?.localFile?.folderId === file.folderId)
        tx.objectStore("audioFiles").put(file);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
async function deleteTracks(ids: string[]): Promise<void> {
  const removed = new Set(ids);
  if (!removed.size) return;
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["tracks", "audioBlobs", "audioFiles", "listeningHistory", "playlists"], "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
    try {
      for (const id of removed) {
        for (const store of ["tracks", "audioBlobs", "audioFiles", "listeningHistory"]) tx.objectStore(store).delete(id);
      }
      const playlists = tx.objectStore("playlists");
      const request = playlists.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const playlist = cursor.value as Playlist;
        if (playlist.trackIds.some(id => removed.has(id)))
          cursor.update({ ...playlist, trackIds: playlist.trackIds.filter(id => !removed.has(id)) });
        cursor.continue();
      };
    } catch (error) { tx.abort(); reject(error); }
  });
}
async function deleteTrack(id: string): Promise<void> {
  return deleteTracks([id]);
}
async function loadTracks(): Promise<Track[]> {
  await changeListeningHistory((history) => history);
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["tracks", "listeningHistory"]);
    const metadata = tx.objectStore("tracks").getAll();
    const history = tx.objectStore("listeningHistory").getAll();
    tx.oncomplete = () => {
      const byId = new Map<string, ListeningHistory>(
        history.result.map((entry: ListeningHistory) => [entry.id, entry]),
      );
      resolve(
        metadata.result.map((track: StoredTrack) => ({
          ...unpackStoredTrack(track),
          ...byId.get(track.id),
        })),
      );
    };
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
async function loadBlob(id: string): Promise<Blob | undefined> {
  const db = await database();
  const { linked, path } = await new Promise<{ linked?: LinkedAudioFile; path?: string }>((resolve, reject) => {
    const tx = db.transaction(["audioFiles", "tracks"]);
    const request = tx.objectStore("audioFiles").get(id);
    const track = tx.objectStore("tracks").get(id);
    tx.oncomplete = () => resolve({ linked: request.result, path: track.result?.localFile?.path });
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
  if (linked) return readLinkedAudio(linked, path);
  return new Promise((resolve, reject) => {
    const tx = db.transaction("audioBlobs");
    const request = tx.objectStore("audioBlobs").get(id);
    tx.oncomplete = () => resolve(request.result?.blob);
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
async function write(store: string, operation: (s: IDBObjectStore) => void) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    operation(tx.objectStore(store));
    tx.oncomplete = () => resolve();
    tx.onerror = (event) => reject(transactionError(tx, event));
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
      tx.onerror = (event) => reject(transactionError(tx, event));
      tx.onabort = () =>
        reject(
          missing
            ? new AppError("playlist-not-found", "플레이리스트를 찾을 수 없습니다.")
            : transactionError(tx),
        );
    },
  );
}
async function updateTrack(
  id: string,
  change: (previous: Track) => Track,
): Promise<Track | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["tracks", "listeningHistory"], "readwrite");
    const store = tx.objectStore("tracks");
    const request = store.get(id);
    const history = tx.objectStore("listeningHistory").get(id);
    let result: Track | undefined;
    // Both requests were queued in this transaction; history runs after metadata.
    history.onsuccess = () => {
      if (!request.result) return;
      const previous = { ...unpackStoredTrack(request.result), ...history.result } as Track;
      try {
        result = change(previous);
        store.put(splitTrack(result).metadata);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
// Update selected metadata in one transaction: either every tag edit commits or none do.
async function updateTags(ids: string[], tags: string[], action: "add" | "remove") {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return [];
  const db = await database();
  return new Promise<Pick<Track, "id" | "tags">[]>((resolve, reject) => {
    const tx = db.transaction("tracks", "readwrite");
    const store = tx.objectStore("tracks");
    const result: Pick<Track, "id" | "tags">[] = [];
    for (const id of uniqueIds) {
      const request = store.get(id);
      request.onsuccess = () => {
        const previous = request.result as Track | undefined;
        if (!previous) return;
        const nextTags = changeTags(previous.tags, tags, action);
        store.put({ ...previous, tags: nextTags });
        result.push({ id, tags: nextTags });
      };
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
async function setTracksHidden(ids: string[], hidden: boolean): Promise<Pick<Track, "id" | "hidden">[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("tracks", "readwrite");
    const store = tx.objectStore("tracks");
    const saved: Pick<Track, "id" | "hidden">[] = [];
    for (const id of new Set(ids)) {
      const request = store.get(id);
      request.onsuccess = () => {
        if (!request.result) return;
        store.put({ ...request.result, hidden });
        saved.push({ id, hidden });
      };
    }
    tx.oncomplete = () => resolve(saved);
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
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
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
async function loadPlaylists(): Promise<Playlist[]> {
  const playlists = orderPlaylists(await read<Playlist>("playlists"));
  return playlists.some((playlist) => !Number.isFinite(playlist.order))
    ? savePlaylistOrder(playlists.map((playlist) => playlist.id))
    : playlists;
}
async function changeListeningHistory(
  change: (tracks: ListeningHistory[]) => ListeningHistory[],
) {
  const db = await database();
  return new Promise<ListeningHistory[]>((resolve, reject) => {
    const tx = db.transaction("listeningHistory", "readwrite");
    const store = tx.objectStore("listeningHistory");
    const request = store.getAll();
    let result: ListeningHistory[] = [];
    request.onsuccess = () => {
      const previous = request.result as ListeningHistory[];
      result = enforceRecentLimit(change(previous));
      const byId = new Map(previous.map((track) => [track.id, track]));
      for (const track of result)
        if (track !== byId.get(track.id)) store.put(track);
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = (event) => reject(transactionError(tx, event));
    tx.onabort = () => reject(transactionError(tx));
  });
}
export const storage = {
  tracks: loadTracks,
  blob: loadBlob,
  playlists: loadPlaylists,
  usage,
  compactTrackMedia,
  addTrack: (track: Track) => retryAfterCompaction(() => addTrack(track)),
  addLinkedTrack: (track: Track, file: LinkedAudioFile) => retryAfterCompaction(() => addLinkedTrack(track, file)),
  linkedFiles: () => read<LinkedAudioFile>("audioFiles"),
  reconnectFile,
  addTracks: (tracks: Track[]) => retryAfterCompaction(() => addTracks(tracks)),
  patchTrack: (id: string, patch: TrackPatch) =>
    updateTrack(id, (previous) => ({ ...previous, ...patch })),
  saveTrackDetails: (id: string, patch: TrackDetailsPatch) => updateTrack(id, previous => {
    const next = { ...previous, ...patch };
    if (patch.markers !== undefined) next.markers = validateMarkers(next, patch.markers);
    if (patch.youtubeSegments !== undefined) next.youtubeSegments = validateYouTubeSegments(next, patch.youtubeSegments, true);
    return next;
  }),
  saveMarkers: (id: string, markers: TrackMarker[]) =>
    updateTrack(id, previous => ({ ...previous, markers: validateMarkers(previous, markers) })),
  renameMarker: (id: string, markerId: string, title: string) =>
    updateTrack(id, previous => {
      const name = normalizeMarkerTitle(title);
      return { ...previous, markers: (previous.markers ?? []).map(marker => marker.id === markerId ? { ...marker, title: name } : marker) };
    }),
  deleteMarker: (id: string, markerId: string) =>
    updateTrack(id, previous => ({ ...previous, markers: (previous.markers ?? []).filter(marker => marker.id !== markerId) })),
  addMarker: (id: string, time: number) =>
    updateTrack(id, previous => ({ ...previous, markers: addTrackMarker(previous, time) })),
  toggleFavorite: (id: string) =>
    updateTrack(id, (previous) => ({
      ...previous,
      favorite: !previous.favorite,
    })),
  repairBpm: (id: string) =>
    updateTrack(id, (previous) => clearInvalidBpm(previous)),
  completeAnalysis: (id: string, result: AnalysisResult) =>
    updateTrack(id, (previous) => applyAnalysis(previous, result)),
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
  updateTags,
  setTracksHidden,
  savePlaylist: (playlist: Playlist) =>
    write("playlists", (s) => s.put(playlist)),
  deleteTrack,
  deleteTracks,
  deletePlaylist: (id: string) => write("playlists", (s) => s.delete(id)),
  addToPlaylist: (id: string, ids: string[]) =>
    changePlaylist(id, (playlist) => appendTracks(playlist, ids)),
  removeFromPlaylist: (id: string, ids: string[]) =>
    changePlaylist(id, (playlist) => removeTracks(playlist, ids)),
  renamePlaylist: (id: string, name: string) =>
    changePlaylist(id, (playlist) => ({ ...playlist, name: name.trim() })),
  savePlaylistOrder,
};
