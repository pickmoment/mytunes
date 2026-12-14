import { formatTime } from "./library";
import type { Track, TrackMarker } from "./types";

export const MAX_MARKERS = 100;
export const MAX_MARKER_TITLE_LENGTH = 100;
const POSITION_EPSILON = 0.05;
export class MarkerError extends Error {}

export function normalizeMarkerTitle(title?: string): string | undefined {
  if (title !== undefined && (typeof title !== "string" || title.trim().length > MAX_MARKER_TITLE_LENGTH))
    throw new MarkerError(`마커 이름은 ${MAX_MARKER_TITLE_LENGTH}자 이내로 입력해 주세요.`);
  return title?.trim() || undefined;
}

export function validateMarkers(track: Pick<Track, "duration">, markers: TrackMarker[]): TrackMarker[] {
  if (markers.length > MAX_MARKERS) throw new MarkerError(`마커는 곡마다 최대 ${MAX_MARKERS}개까지 저장할 수 있어요.`);
  const ids = new Set<string>();
  const sorted = markers.map((marker, index) => {
    if (typeof marker.id !== "string" || !marker.id || ids.has(marker.id))
      throw new MarkerError(`${index + 1}번 마커 정보가 올바르지 않습니다.`);
    ids.add(marker.id);
    const title = normalizeMarkerTitle(marker.title);
    if (!Number.isFinite(marker.time) || marker.time < 0 || (track.duration > 0 && marker.time > track.duration))
      throw new MarkerError(`${index + 1}번 마커 시간을 곡 길이 안에서 입력해 주세요.`);
    return { id: marker.id, title, time: marker.time };
  }).sort((a, b) => a.time - b.time);
  if (sorted.some((marker, index) => index > 0 && marker.time - sorted[index - 1].time < POSITION_EPSILON))
    throw new MarkerError("같은 시점에는 마커를 하나만 저장해 주세요(최소 0.05초 간격).");
  return sorted;
}

export function trackMarkers(track?: Pick<Track, "markers" | "duration">): TrackMarker[] {
  return (track?.markers ?? []).filter(marker =>
    Number.isFinite(marker.time) && marker.time >= 0 && (!track?.duration || marker.time <= track.duration),
  ).slice().sort((a, b) => a.time - b.time);
}

export function addTrackMarker(track: Track, time: number): TrackMarker[] {
  return validateMarkers(track, [...(track.markers ?? []), {
    id: crypto.randomUUID(), time,
  }]);
}

export function addSegmentStartMarkers(track: Track, markers: TrackMarker[]): TrackMarker[] {
  const combined = [...markers];
  for (const segment of track.youtubeSegments ?? []) {
    if (combined.some(marker => Math.abs(marker.time - segment.start) < POSITION_EPSILON)) continue;
    const title = segment.title.slice(0, MAX_MARKER_TITLE_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
    combined.push({ id: crypto.randomUUID(), title, time: segment.start });
  }
  return validateMarkers(track, combined);
}

export function adjacentMarker(markers: TrackMarker[], time: number, direction: -1 | 1): TrackMarker | undefined {
  const sorted = markers.slice().sort((a, b) => a.time - b.time);
  return direction === 1
    ? sorted.find(marker => marker.time > time + POSITION_EPSILON)
    : sorted.reverse().find(marker => marker.time < time - POSITION_EPSILON);
}

export function markerTime(time: number): string {
  if (!Number.isFinite(time) || time < 0) return String(time);
  const rounded = Math.round(time * 1000) / 1000;
  const fraction = rounded.toFixed(3).split(".")[1].replace(/0+$/, "");
  return formatTime(rounded) + (fraction ? `.${fraction}` : "");
}
