import type { Track } from "./types";

// Keep shared original/current media once on disk. Hydrate before every metadata
// mutation so edits never replace the original artwork/lyrics used by Reset.
export interface StoredTrack extends Track {
  initialMediaRefs?: { artwork?: true; lyrics?: true };
}
export function unpackStoredTrack(stored: StoredTrack): Track {
  const { initialMediaRefs, ...track } = stored;
  if (!initialMediaRefs || !track.initialInfo) return track;
  return { ...track, initialInfo: {
    ...track.initialInfo,
    ...(initialMediaRefs.artwork ? { artwork: track.artwork } : {}),
    ...(initialMediaRefs.lyrics ? { lyrics: track.lyrics } : {}),
  } };
}
export function packStoredTrack(track: Track): StoredTrack {
  if (!track.initialInfo) return track;
  const initialInfo = { ...track.initialInfo };
  const initialMediaRefs: NonNullable<StoredTrack["initialMediaRefs"]> = {};
  if (track.artwork !== undefined && track.artwork === initialInfo.artwork) {
    delete initialInfo.artwork;
    initialMediaRefs.artwork = true;
  }
  if (track.lyrics !== undefined && initialInfo.lyrics !== undefined &&
      (track.lyrics === initialInfo.lyrics || JSON.stringify(track.lyrics) === JSON.stringify(initialInfo.lyrics))) {
    delete initialInfo.lyrics;
    initialMediaRefs.lyrics = true;
  }
  return { ...track, initialInfo, ...(Object.keys(initialMediaRefs).length ? {initialMediaRefs} : {}) };
}
