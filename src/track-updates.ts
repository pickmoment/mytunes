import type { Track, TrackMarker } from "./types";

// History and source data have dedicated operations; metadata updates cannot replace them.
export type TrackPatch = Partial<
  Omit<
    Track,
    | "id"
    | "blob"
    | "localFile"
    | "source"
    | "url"
    | "addedAt"
    | "playCount"
    | "playCountResetAt"
    | "lastPlayedAt"
    | "recentRemovedAt"
    | "favorite"
    | "markers"
  >
>;

export type TrackDetailsPatch = TrackPatch & { markers?: TrackMarker[] };

export type AnalysisResult = Pick<
  Track,
  "duration" | "bpm" | "bpmSource" | "analysis" | "note"
>;

export function applyAnalysis(previous: Track, result: AnalysisResult): Track {
  return {
    ...previous,
    duration: result.duration || previous.duration,
    initialInfo: previous.initialInfo
      ? {
          ...previous.initialInfo,
          bpm: result.bpm,
          bpmSource: result.bpmSource,
          analysis: result.analysis,
          note: result.note,
        }
      : undefined,
    bpm: previous.bpmSource === "manual" ? previous.bpm : result.bpm,
    bpmSource: previous.bpmSource === "manual" ? "manual" : result.bpmSource,
    analysis: result.analysis,
    bpmRepairPending: false,
    note: result.note,
  };
}
