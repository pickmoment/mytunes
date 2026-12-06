import type { InitialTrackInfo, Track } from "./types";

export function captureTrackInfo(track: Track): InitialTrackInfo {
  return {
    title: track.title,
    artist: track.artist,
    album: track.album,
    genre: track.genre,
    year: track.year,
    bpm: track.bpm,
    bpmSource: track.bpmSource,
    analysis: track.analysis,
    note: track.note,
  };
}

export function restoreTrackInfo(
  track: Track,
  initialInfo: InitialTrackInfo,
): Track {
  return { ...track, ...initialInfo, initialInfo, bpmRepairPending: false };
}
