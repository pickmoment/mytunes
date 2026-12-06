import type { ILyricsTag, IAudioMetadata } from "music-metadata";
import type { EmbeddedLyrics, LyricLine } from "./types";

// ID3 SYLT timestamp format 2 is milliseconds; frame numbers are not seconds.
const MILLISECOND_TIMESTAMPS = 2;
export const LYRICS_VERSION = 1;
export function parseLrc(text: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const offset = Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1] ?? 0) / 1000;
  for (const raw of text.split(/\r?\n/)) {
    const matches = [
      ...raw.matchAll(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g),
    ];
    const content = raw
      .replace(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g, "")
      .trim();
    for (const match of matches) {
      const fraction = Number((match[3] ?? "").padEnd(3, "0")) / 1000;
      lines.push({
        time: Math.max(
          0,
          Number(match[1]) * 60 + Number(match[2]) + fraction - offset,
        ),
        text: content,
      });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}
export function extractEmbeddedLyrics(
  tags?: readonly Partial<ILyricsTag>[],
  native?: IAudioMetadata["native"],
): EmbeddedLyrics | undefined {
  // Common tags may already have lost LRC offsets and repeated timestamps.
  // Read original lyric fields before falling back to normalized metadata.
  const originals: Partial<ILyricsTag>[] = [];
  for (const entries of Object.values(native ?? {})) {
    for (const entry of entries) {
      if (
        !/^(USLT|ULT|SYLT|LYRICS|UNSYNCEDLYRICS|©lyr|WM\/Lyrics)$/i.test(
          entry.id,
        )
      )
        continue;
      if (typeof entry.value === "string")
        originals.push({ text: entry.value });
      else if (
        entry.value &&
        typeof entry.value === "object" &&
        ("text" in entry.value || "syncText" in entry.value)
      )
        originals.push(entry.value as Partial<ILyricsTag>);
    }
  }
  const candidates: EmbeddedLyrics[] = [];
  for (const tag of [...originals, ...(tags ?? [])]) {
    const raw =
      typeof tag.text === "string"
        ? tag.text.replace(/\r\n?/g, "\n").replace(/\0/g, "").trim()
        : "";
    const sync = tag.syncText ?? [];
    let lines: LyricLine[] =
      tag.timeStampFormat === MILLISECOND_TIMESTAMPS
        ? sync
            .filter(
              (line) =>
                typeof line.text === "string" &&
                Number.isFinite(line.timestamp) &&
                line.timestamp! >= 0,
            )
            .map((line) => ({
              time: line.timestamp! / 1000,
              text: line.text.trim(),
            }))
            .sort((a, b) => a.time - b.time)
        : [];
    if (!lines.length) lines = parseLrc(raw);
    const text = lines.length
      ? lines
          .map((line) => line.text)
          .join("\n")
          .trim()
      : raw ||
        sync
          .map((line) => line.text ?? "")
          .join("\n")
          .trim();
    if (text) candidates.push({ text, lines, language: tag.language });
  }
  return (
    candidates.find((candidate) => candidate.lines.length > 0) ?? candidates[0]
  );
}
export function activeLyricIndex(lines: LyricLine[], position: number): number {
  let low = 0,
    high = lines.length - 1,
    result = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].time <= position) {
      result = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  return result;
}
