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
    artwork: track.artwork,
    lyrics: track.lyrics,
    lyricsVersion: track.lyricsVersion,
    lyricsStatus: track.lyricsStatus,
    duration: track.duration,
    format: track.format,
    size: track.size,
  };
}

export function restoreTrackInfo(
  track: Track,
  initialInfo: InitialTrackInfo,
): Track {
  return { ...track, ...initialInfo, initialInfo, bpmRepairPending: false };
}
