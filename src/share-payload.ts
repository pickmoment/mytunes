import type { Track, UserTrackEdits } from "./types";
import { importLinkTracks } from "./link-transfer";
import { youtubeVideoId } from "./youtube";
import { dropboxFile, normalizeDropboxUrl } from "./dropbox";
import { MAX_MARKERS } from "./markers";
import { editedFields, userTrackEdits } from "./user-track-edits";
import { MAX_YOUTUBE_SEGMENTS } from "./youtube-segments";

export const MAX_SHARE_BYTES = 256 * 1024;
const utf8 = new TextEncoder();
const videoIdPattern = /^[\w-]{11}$/;
const tooLarge = () => new Error("공유 목록이 너무 커요. 곡 수를 줄이거나 JSON 파일로 내보내 주세요.");

// Version 3: [layout (rows/sparse rows/columns), string dictionary, data]. Fields:
// URL/video ID, display title/artist, edited album/genre/year/BPM, segment bounds,
// saved segment plans and markers. false means an explicitly cleared year/BPM.
// Only text slots may contain numeric dictionary references.
function packUrl(input: string): string {
  try {
    const url = new URL(normalizeDropboxUrl(input));
    const file = dropboxFile(url);
    if (file) return `!${file.kind === "s" ? "s/" : ""}${url.pathname.split("/").slice(file.kind === "s" ? 2 : 3).join("/")}${url.search}`;
  } catch { /* URL validation is performed when reading the payload. */ }
  return input.replace(/^https:\/\//, "~").replace(/^http:\/\//, "^");
}
function unpackUrl(input: string): string {
  if (input.startsWith("!")) return `https://dl.dropboxusercontent.com/${input.startsWith("!s/") ? input.slice(1) : `scl/fi/${input.slice(1)}`}`;
  return input.replace(/^~/, "https://").replace(/^\^/, "http://");
}

export function sharePayloads(tracks: Track[]): string[] {
  if (tracks.length > 10000) throw tooLarge();
  const rows = tracks.map(track => {
    const id = track.source === "youtube" ? youtubeVideoId(track.url || "") : undefined;
    const edits = {...userTrackEdits(track), title: track.title, artist: track.artist};
    const row: unknown[] = [
      id ?? packUrl(track.url || ""),
      ...editedFields.map(key => Object.hasOwn(edits, key) ? edits[key] ?? false : null),
      track.youtubeStart ?? null, track.youtubeEnd ?? null,
      track.youtubeSegments?.map(part => [part.title, part.start, part.end]) ?? null,
      track.markers?.length ? track.markers.map(marker => [marker.title ?? null, marker.time]) : null,
    ];
    while (row.at(-1) === null) row.pop();
    return row;
  });
  const plain = JSON.stringify([0, [], rows]);
  if (utf8.encode(plain).byteLength > MAX_SHARE_BYTES) throw tooLarge();
  const counts = new Map<string, number>();
  const visit = (value: unknown) => {
    if (typeof value === "string") counts.set(value, (counts.get(value) ?? 0) + 1);
    else if (Array.isArray(value)) value.forEach(visit);
  };
  visit(rows);
  const dictionary = [...counts].filter(([value, count]) => count > 1 && utf8.encode(value).length > 3).map(([value]) => value);
  const indices = new Map(dictionary.map((value, i) => [value, i]));
  const intern = (value: unknown): unknown => typeof value === "string" ? indices.get(value) ?? value : Array.isArray(value) ? value.map(intern) : value;
  // Compare after compression too: a string table can make gzip less efficient.
  const variants = new Set<string>();
  for (const dict of [[], dictionary]) {
    const values = (dict.length ? intern(rows) : rows) as unknown[][];
    variants.add(JSON.stringify([0, dict, values]));
    // A bit mask replaces interior nulls without losing optional fields.
    const sparse = values.map(row => {
      let mask = 0;
      const fields: unknown[] = [];
      row.forEach((value, index) => { if (value != null) { mask |= 1 << index; fields.push(value); } });
      return [mask, ...fields];
    });
    variants.add(JSON.stringify([1, dict, sparse]));
    const width = Math.max(...values.map(row => row.length));
    const columns = Array.from({length: width}, (_, i) => values.map(row => row[i] ?? null));
    variants.add(JSON.stringify([2, dict, columns]));
  }
  return [...variants].filter(payload => utf8.encode(payload).byteLength <= MAX_SHARE_BYTES);
}

export function readSharePayload(payload: string): Track[] {
  const packet: unknown = JSON.parse(payload);
  const invalid = () => new Error("공유 데이터 형식이 올바르지 않습니다.");
  if (!Array.isArray(packet) || packet.length !== 3) throw invalid();
  const [layout, dictionary, data] = packet;
  if (![0, 1, 2].includes(layout) || !Array.isArray(data)) throw invalid();
  let rows: unknown[] = data;
  if (layout === 1) {
    if (data.length > 10000) throw invalid();
    rows = data.map(row => {
      if (!Array.isArray(row) || !Number.isInteger(row[0]) || row[0] < 1 || row[0] > 2047 || !(row[0] & 1)) throw invalid();
      let index = 1;
      const dense = Array.from({length: 11}, (_, i) => row[0] & (1 << i) ? row[index++] : null);
      if (index !== row.length) throw invalid();
      return dense;
    });
  } else if (layout === 2) {
    if (!data.length || data.length > 11 || !Array.isArray(data[0]) || !data[0].length || data[0].length > 10000) throw invalid();
    const count = data[0].length;
    if (data.some(column => !Array.isArray(column) || column.length !== count)) throw invalid();
    rows = Array.from({length: count}, (_, i) => data.map(column => column[i]));
  }
  if (!Array.isArray(dictionary) || dictionary.some(value => typeof value !== "string") || !Array.isArray(rows) || !rows.length || rows.length > 10000) throw invalid();
  let expandedBytes = 0;
  const text = (value: unknown, optional = true): string | undefined => {
    if (value == null && optional) return;
    const result: unknown = typeof value === "number" && Number.isInteger(value) && value >= 0 ? dictionary[value] : value;
    if (typeof result !== "string") throw invalid();
    expandedBytes += utf8.encode(result).byteLength;
    if (expandedBytes > MAX_SHARE_BYTES) throw tooLarge();
    return result;
  };
  const number = (value: unknown): number | undefined => {
    if (value == null) return;
    if (typeof value !== "number" || !Number.isFinite(value)) throw invalid();
    return value;
  };
  const tracks = rows.map(row => {
    if (!Array.isArray(row) || row.length < 1 || row.length > 11) throw invalid();
    const ref = text(row[0], false)!;
    const youtube = videoIdPattern.test(ref);
    const edits: UserTrackEdits = {};
    editedFields.forEach((key, i) => {
      const value = row[i + 1];
      if (value == null) return;
      const parsed = key === "year" || key === "bpm" ? value === false ? null : number(value) : text(value, false);
      if (key === "year" && parsed !== null && (typeof parsed !== "number" || !Number.isInteger(parsed) || parsed < 1000 || parsed > 2999)) throw invalid();
      if (key === "bpm" && parsed !== null && (typeof parsed !== "number" || parsed < 1 || parsed > 999)) throw invalid();
      Object.assign(edits, {[key]: parsed});
    });
    const url = youtube ? `https://www.youtube.com/watch?v=${ref}` : unpackUrl(ref);
    let name = youtube ? `YouTube · ${ref}` : "링크 음악";
    try { if (!youtube) name = decodeURIComponent(new URL(url).pathname.split("/").pop() || name).replace(/\.[^.]+$/, ""); } catch { /* Validated below. */ }
    for (const [index, limit] of [[9, MAX_YOUTUBE_SEGMENTS], [10, MAX_MARKERS]]) {
      if (row[index] != null && (!Array.isArray(row[index]) || row[index].length > limit)) throw invalid();
    }
    const entry = {
      source: youtube ? "youtube" : "url", url,
      ...edits, title: edits.title ?? name,
      youtubeStart: number(row[7]), youtubeEnd: number(row[8]),
      markers: row[10]?.map((marker: unknown) => {
        if (!Array.isArray(marker) || marker.length !== 2) throw invalid();
        const title = text(marker[0]), time = number(marker[1]);
        if (time === undefined) throw invalid();
        return { id: crypto.randomUUID(), title, time };
      }),
      youtubeSegments: row[9]?.map((part: unknown) => {
        if (!Array.isArray(part) || part.length !== 3) throw invalid();
        const title = text(part[0], false), start = number(part[1]), end = number(part[2]);
        if (start === undefined || end === undefined) throw invalid();
        return { title, start, end };
      }),
    };
    const track = importLinkTracks(JSON.stringify({format: "mytunes-links", version: 1, tracks: [entry]}))[0];
    const sanitized: UserTrackEdits = {};
    for (const key of editedFields) if (Object.hasOwn(edits, key)) Object.assign(sanitized, {[key]: track[key] ?? null});
    return {...track, userEdits: sanitized};
  });
  return tracks;
}
