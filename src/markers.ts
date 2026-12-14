import { formatTime } from "./library";
import type { Track, TrackMarker } from "./types";
import { parseVideoTime } from "./youtube-segments";

export const MAX_MARKERS = 500;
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

export function markerTitleSearch(query: string) {
  const words = query.trim().normalize("NFC").toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return (title = "") => {
    if (!words.length) return true;
    const text = title.normalize("NFC").toLocaleLowerCase();
    return words.every(word => text.includes(word));
  };
}

export function markerTitleAt(markers: TrackMarker[], position: number): string | undefined {
  if (!Number.isFinite(position)) return;
  const nextIndex = markers.findIndex(marker => marker.time > position);
  const index = (nextIndex === -1 ? markers.length : nextIndex) - 1;
  const marker = markers[index];
  return marker ? marker.title?.trim() || `${index + 1}번 마커` : undefined;
}

export function trackTitleWithMarker(title: string, marker?: string): string {
  return marker ? `${marker} · ${title}` : title;
}

export function addTrackMarker(track: Track, time: number): TrackMarker[] {
  return validateMarkers(track, [...(track.markers ?? []), {
    id: crypto.randomUUID(), time,
  }]);
}

export function importMarkerText(track: Pick<Track, "duration">, markers: TrackMarker[], text: string): TrackMarker[] {
  const clock = String.raw`\d+(?::\d+){1,2}(?:\.\d+)?`;
  const entryNumber = String.raw`\d+\\?\.[^\S\r\n]+`;
  const timestamps = new RegExp([
    String.raw`\[[ \t]*(?<bracketedTime>${clock})[ \t]*\](?:\((?<timestampUrl>[^\s)]+)\))?`,
    String.raw`(?:^[ \t]*(?:[-*•][ \t]+)?|(?<![ \t])[ \t]{2,})(?<lineTime>${clock})(?=[ \t]+|$)`,
    // A plain timestamp can end a numbered entry on the same line or before a line break.
    String.raw`(?<=\s)(?<trailingTime>${clock})(?=[^\S\r\n]*$|\s+${entryNumber})`,
    String.raw`(?<=\s)(?<inlineTime>${clock})(?=\s|$)`,
  ].join("|"), "gm");
  const candidates = [...text.matchAll(timestamps)];
  const numberedMatches = candidates.filter(match => match.groups?.inlineTime === undefined);
  const conventionalMatches = numberedMatches.filter(match => match.groups?.trailingTime === undefined);

  const numberedTitle = new RegExp(String.raw`(?:^|[\r\n])[^\S\r\n]*${entryNumber}([^\r\n]+)$`);
  const lineBreak = /\r\n?|\n/;
  const bareUrl = /(^|[ \t])https?:\/\/\S+/g;
  function textBeforeTimestamps(matches: typeof candidates) {
    return matches.map((match, index) => {
      const previous = matches[index - 1];
      return text.slice(previous ? previous.index + previous[0].length : 0, match.index);
    });
  }
  function readNumberedTitles(matches: typeof candidates) {
    return textBeforeTimestamps(matches).map(title => title.trim().match(numberedTitle)?.[1]);
  }
  // Only use trailing plain timestamps when every candidate follows a numbered title.
  const candidateTitles = readNumberedTitles(numberedMatches);
  let matches = candidateTitles.every(title => title !== undefined) ? numberedMatches : conventionalMatches;
  const numberedTitles = matches === numberedMatches ? candidateTitles : readNumberedTitles(matches);
  const hasNumberedTitles = numberedTitles.length > 0 && numberedTitles.every(title => title !== undefined);
  let precedingTitles = hasNumberedTitles ? numberedTitles : undefined;

  if (!precedingTitles) {
    // A title-first list has a title on the same line before each timestamp and no title
    // after the last one. Brackets distinguish explicit timestamps from clocks inside titles.
    const bracketedMatches = conventionalMatches.filter(match => match.groups?.bracketedTime !== undefined);
    const linkedMatches = bracketedMatches.filter(match => match.groups?.timestampUrl !== undefined);
    for (const possibleMatches of [linkedMatches, bracketedMatches, candidates]) {
      const last = possibleMatches.at(-1);
      if (!last || text.slice(last.index + last[0].length).split(lineBreak, 1)[0].replace(bareUrl, "").trim()) continue;
      const titles = textBeforeTimestamps(possibleMatches).map(before =>
        (before.split(lineBreak).at(-1) ?? "").replace(bareUrl, "").trim().replace(/^[-*•][ \t]+/, ""));
      if (!titles.every(Boolean)) continue;
      matches = possibleMatches;
      precedingTitles = titles;
      break;
    }
  }
  if (!matches.length) throw new MarkerError("텍스트에서 분:초 또는 시:분:초 형식의 시간을 찾지 못했어요.");
  if (matches.length > MAX_MARKERS) throw new MarkerError(`한 번에 마커 ${MAX_MARKERS}개까지 가져올 수 있어요.`);

  const combined = [...markers];
  for (const [index, match] of matches.entries()) {
    const { bracketedTime, lineTime, trailingTime, inlineTime } = match.groups ?? {};
    const time = parseVideoTime(bracketedTime ?? lineTime ?? trailingTime ?? inlineTime ?? "");
    if (time === undefined || (track.duration > 0 && time > track.duration))
      throw new MarkerError(`텍스트의 ${index + 1}번째 시간을 곡 길이 안에서 입력해 주세요.`);
    if (combined.some(marker => Math.abs(marker.time - time) < POSITION_EPSILON)) continue;

    const rawTitle = precedingTitles?.[index]
      ?? text.slice(match.index + match[0].length, matches[index + 1]?.index);
    const unlinkedTitle = rawTitle.trim()
      .split(lineBreak, 1)[0]
      // YouTube comments can add an inline category heading followed by a custom emoji.
      .replace(/(?<![ \t])[ \t]{2,}[^()[\]\r\n]+\[[^\]\r\n]+\]\(https?:\/\/[^\s)]*\/s\/gaming\/emoji\/[^\s)]*\)$/, "")
      .replace(/\[([^\]\r\n]+)\]\([^\s)]+\)/g, "$1")
      .replace(bareUrl, "");
    const title = (precedingTitles ? unlinkedTitle : unlinkedTitle.replace(/^[-–—|][ \t]+/, ""))
      .trim()
      .slice(0, MAX_MARKER_TITLE_LENGTH)
      .replace(/[\uD800-\uDBFF]$/, "");
    combined.push({ id: crypto.randomUUID(), title, time });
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
