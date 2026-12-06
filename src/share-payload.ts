import type { Track } from "./types";
import { importLinkTracks } from "./link-transfer";
import { youtubeVideoId } from "./youtube";

export const MAX_SHARE_BYTES = 256 * 1024;
const utf8 = new TextEncoder();
const videoIdPattern = /^[\w-]{11}$/;
const tooLarge = () => new Error("공유 목록이 너무 커요. 곡 수를 줄이거나 JSON 파일로 내보내 주세요.");

// Version 2: [string dictionary, track tuples]. Tuple fields:
// URL/video ID, title, artist, album, genre, tags, year, BPM, duration,
// artwork URL, favorite (1), segment start, segment end, saved segment tuples, marker tuples.
// Only text slots may contain numeric dictionary references.
export function sharePayloads(tracks: Track[]): string[] {
  if (tracks.length > 10000) throw tooLarge();
  const rows = tracks.map(track => {
    const id = track.source === "youtube" ? youtubeVideoId(track.url || "") : undefined;
    const row: unknown[] = [
      id ?? track.url, track.title || null,
      track.artist === (id ? "YouTube" : "알 수 없는 아티스트") ? null : track.artist || null,
      track.album || null, track.genre || null, track.tags?.length ? track.tags : null,
      track.year ?? null, track.bpm ?? null,
      track.youtubeStart !== undefined ? null : track.duration || null,
      track.artwork && !track.artwork.startsWith("data:") ? track.artwork : null,
      track.favorite ? 1 : null, track.youtubeStart ?? null, track.youtubeEnd ?? null,
      track.youtubeSegments?.map(part => [part.title, part.start, part.end]) ?? null,
      track.markers?.length ? track.markers.map(marker => [marker.title ?? null, marker.time]) : null,
    ];
    while (row.at(-1) === null) row.pop();
    return row;
  });
  const plain = JSON.stringify([[], rows]);
  if (utf8.encode(plain).byteLength > MAX_SHARE_BYTES) throw tooLarge();
  const counts = new Map<string, number>();
  const visit = (value: unknown) => {
    if (typeof value === "string") counts.set(value, (counts.get(value) ?? 0) + 1);
    else if (Array.isArray(value)) value.forEach(visit);
  };
  visit(rows);
  const dictionary = [...counts].filter(([value, count]) => count > 1 && value.length > 3).map(([value]) => value);
  if (!dictionary.length) return [plain];
  const indices = new Map(dictionary.map((value, i) => [value, i]));
  const intern = (value: unknown): unknown => typeof value === "string" ? indices.get(value) ?? value : Array.isArray(value) ? value.map(intern) : value;
  // Compare after compression too: a string table can make gzip less efficient.
  const pooled = JSON.stringify([dictionary, intern(rows)]);
  return utf8.encode(pooled).byteLength <= MAX_SHARE_BYTES ? [plain, pooled] : [plain];
}

export function readSharePayload(payload: string): Track[] {
  const packet: unknown = JSON.parse(payload);
  const invalid = () => new Error("공유 데이터 형식이 올바르지 않습니다.");
  if (!Array.isArray(packet) || packet.length !== 2) throw invalid();
  const [dictionary, rows] = packet;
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
    if (!Array.isArray(row) || row.length < 1 || row.length > 15) throw invalid();
    const ref = text(row[0], false)!;
    const youtube = videoIdPattern.test(ref);
    if (row[5] != null && (!Array.isArray(row[5]) || row[5].length > 100)) throw invalid();
    if (row[10] != null && row[10] !== 1) throw invalid();
    if (row[13] != null && (!Array.isArray(row[13]) || row[13].length > 100)) throw invalid();
    if (row[14] != null && (!Array.isArray(row[14]) || row[14].length > 100)) throw invalid();
    return {
      source: youtube ? "youtube" : "url",
      url: youtube ? `https://www.youtube.com/watch?v=${ref}` : ref,
      title: text(row[1]), artist: text(row[2]), album: text(row[3]), genre: text(row[4]),
      tags: row[5]?.map((tag: unknown) => text(tag, false)), year: number(row[6]), bpm: number(row[7]),
      duration: number(row[8]), artwork: text(row[9]), favorite: row[10] === 1,
      youtubeStart: number(row[11]), youtubeEnd: number(row[12]),
      markers: row[14]?.map((marker: unknown) => {
        if (!Array.isArray(marker) || marker.length !== 2) throw invalid();
        const title = text(marker[0]), time = number(marker[1]);
        if (time === undefined) throw invalid();
        return { id: crypto.randomUUID(), title, time };
      }),
      youtubeSegments: row[13]?.map((part: unknown) => {
        if (!Array.isArray(part) || part.length !== 3) throw invalid();
        const title = text(part[0], false), start = number(part[1]), end = number(part[2]);
        if (start === undefined || end === undefined) throw invalid();
        return { title, start, end };
      }),
    };
  });
  // Reuse URL, metadata and segment validation from file import.
  return importLinkTracks(JSON.stringify({ format: "mytunes-links", version: 1, tracks }));
}
