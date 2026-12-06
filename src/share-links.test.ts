import { afterEach, describe, expect, it, vi } from "vitest";
import { createShareUrl, readShareHash } from "./share-links";
import { createYouTubeTrack } from "./youtube";
import { exportLinkTracks } from "./link-transfer";
import { readSharePayload, sharePayloads } from "./share-payload";
const song = { ...createYouTubeTrack("M7lc1UVf-VE", "한글 🎵 제목"), artist: "채널", tags: ["공부"], youtubeStart: 10, youtubeEnd: 20, duration: 10 };
afterEach(() => vi.unstubAllGlobals());
describe("shareable music URLs", () => {
  it("round-trips Unicode metadata and video segments while preserving the app's hosting path", async () => {
    const url = new URL(await createShareUrl([song], "https://pickmoment.github.io/mytunes/?from=test#old"));
    expect(url.origin + url.pathname).toBe("https://pickmoment.github.io/mytunes/");
    expect(url.search).toBe("");
    expect(url.hash).toMatch(/^#share=2[jgdr]\.[\w-]+$/);
    const tracks = await readShareHash(url.hash);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({title: song.title, artist: song.artist, youtubeStart: 10, youtubeEnd: 20, duration: 10, tags: ["공부"]});
    expect(tracks[0].id).not.toBe(song.id);
  });
  it("supports the uncompressed fallback and excludes embedded images and duplicate tracks", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const url = new URL(await createShareUrl([{...song, artwork: "data:image/png;base64,YWJj"}, song], "https://example.com/app/"));
    expect(url.hash).toContain("2j.");
    const tracks = await readShareHash(url.hash);
    expect(tracks).toHaveLength(1);
    expect(tracks[0].artwork).toBeUndefined();
  });
  it.each(["#share=bad", "#share=99.abc", "#share=1g.bm90LWd6aXA", "#share=1j.bm90LWpzb24", "#share=2g.bm90LWd6aXA", "#share=2j.bm90LWpzb24", "#share="])("rejects a damaged or unsupported URL %s", async hash => {
    await expect(readShareHash(hash)).rejects.toThrow();
  });
  it("refuses excessively long links and empty selections", async () => {
    await expect(createShareUrl([], "https://example.com/")).rejects.toThrow("선택");
    vi.stubGlobal("CompressionStream", undefined);
    await expect(createShareUrl(Array.from({length: 50}, (_, i) => ({...song, url: `https://youtu.be/${String(i).padStart(11, "0")}`, title: `Song ${i} ${"제목".repeat(100)}`})), "https://example.com/")).rejects.toThrow("곡 수를 줄이거나");
  });
  it("limits decompressed data before parsing", async () => {
    const bytes = new Uint8Array(await new Response(new Blob(["a".repeat(300000)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    await expect(readShareHash(`#share=2g.${encoded}`)).rejects.toThrow("공유 링크를 읽지 못했어요");
  });

  it("preserves all shared metadata, URL tracks and saved segment plans in both payload variants", () => {
    const source = { ...song, youtubeStart: undefined, youtubeEnd: undefined, duration: 120, album: "공통 앨범", genre: "Jazz", year: 2026, bpm: 98.5, favorite: true, artwork: "https://example.com/cover.jpg", youtubeSegments: [{ title: "첫 곡 🎵", start: 0, end: 30 }, { title: "두 번째", start: 30, end: 120 }] };
    const audio = { ...source, source: "url" as const, url: "https://example.com/음악.mp3?key=abc", youtubeSegments: undefined };
    const variants = sharePayloads([source, audio]);
    expect(variants).toHaveLength(2);
    for (const payload of variants) {
      const restored = readSharePayload(payload);
      expect(restored[0]).toMatchObject({ title: source.title, artist: source.artist, album: source.album, genre: "Jazz", tags: ["공부"], year: 2026, bpm: 98.5, favorite: true, duration: 120, artwork: source.artwork, youtubeSegments: source.youtubeSegments });
      expect(restored[1]).toMatchObject({ source: "url", url: new URL(audio.url).href, duration: 120 });
    }
  });

  it("removes export headers and defaults and deduplicates before encoding", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const minimal = createYouTubeTrack("M7lc1UVf-VE", "曲");
    const payload = sharePayloads([minimal])[0];
    expect(JSON.parse(payload)).toEqual([[], [["M7lc1UVf-VE", "曲"]]]);
    const single = await createShareUrl([minimal], "https://example.com/");
    expect(await createShareUrl([minimal, minimal], "https://example.com/")).toBe(single);
    expect(readSharePayload(payload)[0]).toMatchObject({ artist: "YouTube", duration: 0, favorite: false });
  });

  it("chooses the shortest supported encoding across plain and dictionary payloads", async () => {
    const tracks = Array.from({ length: 20 }, (_, i) => ({ ...song, url: `https://youtu.be/${String(i).padStart(11, "0")}`, title: `공유 곡 ${i}`, album: "반복 앨범 정보", artist: "반복 아티스트" }));
    const sizes: number[] = [];
    for (const payload of sharePayloads(tracks)) {
      const bytes = new TextEncoder().encode(payload);
      sizes.push(bytes.length);
      for (const format of ["gzip", "deflate", "deflate-raw"] as const) {
        try { new DecompressionStream(format); sizes.push((await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer()).byteLength); }
        catch { /* Unsupported format. */ }
      }
    }
    const url = new URL(await createShareUrl(tracks, "https://example.com/"));
    const encoded = url.hash.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    expect(atob(encoded).length).toBe(Math.min(...sizes));
    expect(await readShareHash(url.hash)).toHaveLength(20);
    const oldPayload = JSON.stringify(JSON.parse(exportLinkTracks(tracks)));
    const oldGzip = await new Response(new Blob([oldPayload]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    expect(atob(encoded).length).toBeLessThan(oldGzip.byteLength);
  });

  it("falls back when compression formats are unsupported or fail", async () => {
    vi.stubGlobal("CompressionStream", class { constructor() { throw new Error("unsupported"); } });
    const url = new URL(await createShareUrl([song], "https://example.com/"));
    expect(url.hash).toContain("2j.");
    expect(await readShareHash(url.hash)).toHaveLength(1);
  });

  it("bounds dictionary expansion and rejects malformed tuple fields and unsafe links", () => {
    const expanding = [["x".repeat(10000)], Array.from({ length: 30 }, () => ["M7lc1UVf-VE", 0])];
    expect(() => readSharePayload(JSON.stringify(expanding))).toThrow();
    for (const packet of [
      [[], [[123]]], [[], [["javascript:alert(1)", "Title"]]],
      [[], [["M7lc1UVf-VE", {}, "Artist"]]],
      [[], [["M7lc1UVf-VE", "Title", null, null, null, [999]]]],
      [[], [["M7lc1UVf-VE", "Title", null, null, null, null, "2026"]]],
    ]) expect(() => readSharePayload(JSON.stringify(packet))).toThrow();
  });
});

it("round-trips optional marker names in plain and dictionary payloads and share URLs", async () => {
  const marked = { ...song, markers: [{ id: "a", time: 0 }, { id: "b", title: "Chorus", time: 5.25 }] };
  for (const payload of sharePayloads([marked])) {
    expect(readSharePayload(payload)[0].markers).toEqual([
      expect.objectContaining({ time: 0 }), expect.objectContaining({ title: "Chorus", time: 5.25 }),
    ]);
  }
  const url = new URL(await createShareUrl([marked], "https://example.com/"));
  const restored = (await readShareHash(url.hash))[0];
  expect(restored.markers?.[0].title).toBeUndefined();
  expect(restored.markers?.[1]).toMatchObject({ title: "Chorus", time: 5.25 });
});
