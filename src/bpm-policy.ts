import type { Track } from "./types";

// Broad enough to retain genuine slow/fast tags (including 192 BPM), while
// excluding broken encodings such as 19200. User-entered values stay explicit.
export const MIN_TAG_BPM = 40;
export const MAX_TAG_BPM = 240;

export function isPlausibleBpm(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= MIN_TAG_BPM &&
    value <= MAX_TAG_BPM
  );
}

export function needsBpmRepair(track: Track): boolean {
  return (
    track.bpmSource !== "manual" &&
    (track.bpmRepairPending === true ||
      (track.bpm !== undefined && !isPlausibleBpm(track.bpm)))
  );
}

export function clearInvalidBpm(track: Track): Track {
  if (!needsBpmRepair(track)) return track;
  return {
    ...track,
    bpm: undefined,
    bpmSource: undefined,
    bpmRepairPending: true,
    analysis: "pending",
    note:
      track.bpm === undefined
        ? track.note
        : `비정상 BPM 값(${track.bpm})을 제외했습니다. 음악 파일을 직접 분석해 확인합니다.`,
  };
}
