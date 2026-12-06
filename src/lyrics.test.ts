import { describe, expect, it } from "vitest";
import { activeLyricIndex, extractEmbeddedLyrics, parseLrc } from "./lyrics";
describe("embedded lyrics", () => {
  it("keeps ordinary embedded lyrics as text", () => {
    expect(
      extractEmbeddedLyrics([
        { text: "첫 구절\r\n다음 구절", language: "kor" },
      ]),
    ).toEqual({ text: "첫 구절\n다음 구절", lines: [], language: "kor" });
    expect(extractEmbeddedLyrics([])).toBeUndefined();
    expect(extractEmbeddedLyrics([{ text: "  " }])).toBeUndefined();
  });
  it("converts SYLT millisecond timestamps to playback seconds", () => {
    expect(
      extractEmbeddedLyrics([
        {
          timeStampFormat: 2,
          syncText: [
            { timestamp: 12500, text: "다음 구절" },
            { timestamp: 1000, text: "첫 구절" },
          ],
        },
      ])?.lines,
    ).toEqual([
      { time: 1, text: "첫 구절" },
      { time: 12.5, text: "다음 구절" },
    ]);
  });
  it("never treats MPEG frame numbers as milliseconds", () => {
    const lyrics = extractEmbeddedLyrics([
      { timeStampFormat: 1, syncText: [{ timestamp: 100, text: "가사" }] },
    ]);
    expect(lyrics?.text).toBe("가사");
    expect(lyrics?.lines).toEqual([]);
  });
  it("parses embedded LRC, repeated timestamps, fractions and offsets", () => {
    expect(
      parseLrc("[offset:-500]\n[00:01.50][00:12.500]반복\n[00:00]시작"),
    ).toEqual([
      { time: 0.5, text: "시작" },
      { time: 2, text: "반복" },
      { time: 13, text: "반복" },
    ]);
    expect(
      extractEmbeddedLyrics([
        { text: "[00:01.25]첫 구절\n[00:04.50]다음 구절" },
      ])?.lines,
    ).toHaveLength(2);
  });
  it("advances positive LRC offsets and clamps timestamps before the start", () => {
    expect(parseLrc("[offset:+500]\n[00:00.20]처음\n[00:02.00]다음")).toEqual([
      { time: 0, text: "처음" },
      { time: 1.5, text: "다음" },
    ]);
  });
  it("preserves original LRC offsets and repeated timestamps before common-tag normalization", () => {
    expect(
      extractEmbeddedLyrics(
        [
          {
            timeStampFormat: 2,
            syncText: [{ timestamp: 2000, text: "[00:04.00]반복" }],
          },
        ],
        {
          vorbis: [
            { id: "LYRICS", value: "[offset:500]\n[00:02.00][00:04.00]반복" },
          ],
        },
      )?.lines,
    ).toEqual([
      { time: 1.5, text: "반복" },
      { time: 3.5, text: "반복" },
    ]);
  });
  it("prefers timed lyrics when both plain and synchronized tags are present", () => {
    expect(
      extractEmbeddedLyrics([{ text: "plain" }, { text: "[00:01.00]synced" }])
        ?.lines[0],
    ).toEqual({ time: 1, text: "synced" });
  });
  it("tracks boundaries, duplicate timestamps and backward seeking", () => {
    const lines = [
      { time: 1, text: "a" },
      { time: 5, text: "b" },
      { time: 5, text: "c" },
      { time: 9, text: "d" },
    ];
    expect(activeLyricIndex(lines, 0)).toBe(-1);
    expect(activeLyricIndex(lines, 1)).toBe(0);
    expect(activeLyricIndex(lines, 5)).toBe(2);
    expect(activeLyricIndex(lines, 10)).toBe(3);
    expect(activeLyricIndex(lines, 2)).toBe(0);
    expect(activeLyricIndex([], 10)).toBe(-1);
  });
});
