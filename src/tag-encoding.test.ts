import { describe, expect, it } from "vitest";
import { parseBlob } from "music-metadata";
import { repairTagEncoding, repairTagText } from "./tag-encoding";
import { extractEmbeddedLyrics } from "./lyrics";

const latin1 = (bytes: number[] | Uint8Array) => String.fromCharCode(...bytes);
const korean = [0xc7, 0xd1, 0xb1, 0xdb]; // 한글, EUC-KR / CP949

describe("legacy Korean music tags", () => {
  it("recovers Korean byte strings and mixed English metadata", () => {
    expect(repairTagText(latin1(korean))).toBe("한글");
    expect(repairTagText(`Artist - ${latin1(korean)} (Live)`)).toBe("Artist - 한글 (Live)");
    expect(repairTagText(`가수 - ${latin1(korean)}`)).toBe("가수 - 한글");
  });

  it("prefers UTF-8 to legacy guesses, including Windows-1252 mojibake", () => {
    const bytes = new TextEncoder().encode("한글 음악");
    expect(repairTagText(latin1(bytes))).toBe("한글 음악");
    expect(repairTagText(new TextDecoder("windows-1252").decode(bytes))).toBe("한글 음악");
  });

  it.each(["한글 음악", "English title", "Beyoncé", "Björk", "Sigur Rós", "Édith Piaf", "Hôtel Costes", "ÄÖÜß", "日本語", "中文", "🎵 노래", "이미 깨진 � 글자", "", "Ç", "ÀÁ"])(
    "preserves valid, incomplete or ambiguous text: %s", text => {
      expect(repairTagText(text)).toBe(text);
    },
  );

  it("normalizes decomposed Korean without changing its spelling", () => {
    expect(repairTagText("한글".normalize("NFD"))).toBe("한글");
  });

  it("preserves artwork bytes and synchronized lyric timestamps without mutating input", () => {
    const data = new Uint8Array(korean);
    const value = { title: latin1(korean), picture: [{ data }], lyrics: [{ syncText: [{ text: latin1(korean), timestamp: 1234 }] }] };
    const fixed = repairTagEncoding(value);
    expect(fixed.title).toBe("한글");
    expect(fixed.lyrics[0].syncText[0]).toEqual({ text: "한글", timestamp: 1234 });
    expect(fixed.picture[0].data).toBe(data);
    expect(value.title).toBe(latin1(korean));
    expect(repairTagEncoding(fixed)).toEqual(fixed);
  });

  it("repairs real ID3v1 parser output", async () => {
    const bytes = new Uint8Array(128);
    bytes.set(new TextEncoder().encode("TAG"));
    for (const offset of [3, 33, 63]) bytes.set(korean, offset);
    const metadata = repairTagEncoding(await parseBlob(new Blob([bytes], { type: "audio/mpeg" }), { duration: false }));
    expect(metadata.common).toMatchObject({ title: "한글", artist: "한글", album: "한글" });
    expect(metadata.native.ID3v1.find(tag => tag.id === "title")?.value).toBe("한글");
  });

  it.each([0, 3])("repairs real ID3v2 text and lyric frames (encoding flag %s)", async encoding => {
    const text = encoding === 0 ? korean : [...new TextEncoder().encode("한글")];
    const frame = (id: string, value: number[]) => [
      ...new TextEncoder().encode(id), 0, 0, 0, value.length, 0, 0, ...value,
    ];
    const frames = [
      ...frame("TIT2", [encoding, ...text]),
      ...frame("TPE1", [encoding, ...text]),
      ...frame("USLT", [encoding, ...new TextEncoder().encode("kor"), 0, ...text]),
    ];
    const size = frames.length;
    const bytes = Uint8Array.from([
      0x49, 0x44, 0x33, 3, 0, 0,
      (size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127,
      ...frames,
    ]);
    const metadata = repairTagEncoding(await parseBlob(new Blob([bytes], { type: "audio/mpeg" }), { duration: false }));
    expect(metadata.common).toMatchObject({ title: "한글", artist: "한글" });
    expect(extractEmbeddedLyrics(metadata.common.lyrics, metadata.native)?.text).toBe("한글");
  });
});
