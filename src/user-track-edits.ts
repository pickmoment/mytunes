import type { Track, UserTrackEdits } from "./types";
import type { TrackPatch } from "./track-updates";

export const editedFields = ["title", "artist", "album", "genre", "year", "bpm"] as const;

export function userTrackEdits(track: Track): UserTrackEdits {
  const edits: UserTrackEdits = {...track.userEdits};
  if (track.initialInfo) {
    for (const key of editedFields) {
      if (track[key] !== track.initialInfo[key])
        Object.assign(edits, {[key]: track[key] ?? null});
    }
  }
  if (track.bpmSource === "manual") edits.bpm = track.bpm ?? null;
  if (track.youtubeStart !== undefined) edits.title = track.title;
  return edits;
}

export function recordUserEdits(track: Track, patch: TrackPatch): UserTrackEdits {
  const edits = userTrackEdits(track);
  const baseline = patch.initialInfo ?? track.initialInfo;
  for (const key of editedFields) {
    if (!Object.hasOwn(patch, key)) continue;
    if (baseline && patch[key] === baseline[key]) delete edits[key];
    else if (baseline || patch[key] !== track[key]) Object.assign(edits, {[key]: patch[key] ?? null});
  }
  return edits;
}

export function applyUserEdits(track: Track, edits: UserTrackEdits): Track {
  const result = {...track, userEdits: edits};
  for (const key of editedFields) {
    if (Object.hasOwn(edits, key)) Object.assign(result, {[key]: edits[key] ?? undefined});
  }
  if (Object.hasOwn(edits, "bpm")) {
    result.bpmSource = result.bpm ? "manual" : undefined;
    result.bpmRepairPending = false;
  }
  return result;
}
