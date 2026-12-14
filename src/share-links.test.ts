import { deflateSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createShareUrl, readShareHash } from "./share-links";
import { createYouTubeTrack } from "./youtube";
import { exportLinkTracks, importLinkTracks } from "./link-transfer";
import { readSharePayload, sharePayloads } from "./share-payload";
const song = { ...createYouTubeTrack("M7lc1UVf-VE", "한글 🎵 제목"), artist: "채널", tags: ["공부"], youtubeStart: 10, youtubeEnd: 20, duration: 10 };
afterEach(() => vi.unstubAllGlobals());
describe("shareable music URLs", () => {
  it("round-trips Unicode metadata and video segments while preserving the app's hosting path", async () => {
    const url = new URL(await createShareUrl([song], "https://pickmoment.github.io/mytunes/?from=test#old"));
    expect(url.origin + url.pathname).toBe("https://pickmoment.github.io/mytunes/");
    expect(url.search).toBe("");
    expect(url.hash).toMatch(/^#share=3[jr]\.[\w-]+$/);
    const tracks = await readShareHash(url.hash);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({title: song.title, artist: song.artist, youtubeStart: 10, youtubeEnd: 20, duration: 10});
    expect(tracks[0].id).not.toBe(song.id);
  });
  it("compresses without native browser APIs and excludes embedded images and duplicate tracks", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const url = new URL(await createShareUrl([{...song, artwork: "data:image/png;base64,YWJj"}, song], "https://example.com/app/"));
    expect(url.hash).toMatch(/3[jr]\./);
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
    await expect(createShareUrl(Array.from({length: 100}, (_, i) => ({...song, url: `https://youtu.be/${String(i).padStart(11, "0")}`, title: Array.from({length: 8}, () => crypto.randomUUID()).join("")})), "https://example.com/")).rejects.toThrow("곡 수를 줄이거나");
  });
  it("limits decompressed data before parsing", async () => {
    const bytes = deflateSync(new TextEncoder().encode("a".repeat(300000)));
    const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    await expect(readShareHash(`#share=3r.${encoded}`)).rejects.toThrow("공유 링크를 읽지 못했어요");
  });

  it("preserves user changes and segment plans while excluding extractable metadata, tags and favorites", () => {
    const source = { ...song, youtubeStart: undefined, youtubeEnd: undefined, duration: 120, album: "공통 앨범", genre: "Jazz", year: 2026, bpm: 98.5, favorite: true, artwork: "https://example.com/cover.jpg", youtubeSegments: [{ title: "첫 곡 🎵", start: 0, end: 30 }, { title: "두 번째", start: 30, end: 120 }] };
    const audio = { ...source, source: "url" as const, url: "https://example.com/음악.mp3?key=abc", youtubeSegments: undefined };
    const variants = sharePayloads([source, audio]);
    expect(variants.length).toBeGreaterThan(1);
    for (const payload of variants) {
      const restored = readSharePayload(payload);
      expect(restored[0]).toMatchObject({ title: source.title, artist: source.artist, album: source.album, genre: "Jazz", tags: undefined, year: 2026, bpm: 98.5, favorite: false, duration: 0, artwork: undefined, youtubeSegments: source.youtubeSegments });
      expect(restored[1]).toMatchObject({ source: "url", url: new URL(audio.url).href, duration: 0 });
    }
  });

  it("removes export headers and defaults and deduplicates before encoding", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const minimal = createYouTubeTrack("M7lc1UVf-VE", "曲");
    const payload = sharePayloads([minimal])[0];
    expect(JSON.parse(payload)).toEqual([0, [], [["M7lc1UVf-VE", "曲", "YouTube"]]]);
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
      sizes.push(deflateSync(bytes, {level: 9, mem: 8}).length);
      try { sizes.push((await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()).byteLength - 6); }
      catch { /* The bundled compressor is always available. */ }
    }
    const url = new URL(await createShareUrl(tracks, "https://example.com/"));
    const encoded = url.hash.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    expect(atob(encoded).length).toBe(Math.min(...sizes));
    expect(await readShareHash(url.hash)).toHaveLength(20);
    const oldPayload = JSON.stringify(JSON.parse(exportLinkTracks(tracks)));
    const oldGzip = await new Response(new Blob([oldPayload]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    expect(atob(encoded).length).toBeLessThan(oldGzip.byteLength);
  });

  it("uses bundled compression when native compression is unsupported", async () => {
    vi.stubGlobal("CompressionStream", class { constructor() { throw new Error("unsupported"); } });
    const repeated = Array.from({length: 10}, (_, i) => ({...song, url: `https://youtu.be/${String(i).padStart(11, "0")}`, title: "Repeated title ".repeat(10)}));
    const url = new URL(await createShareUrl(repeated, "https://example.com/"));
    expect(url.hash).toContain("3r.");
    expect(await readShareHash(url.hash)).toHaveLength(10);
  });

  it("bounds dictionary expansion and rejects malformed tuple fields and unsafe links", () => {
    const expanding = [0, ["x".repeat(10000)], Array.from({ length: 30 }, () => ["M7lc1UVf-VE", 0])];
    expect(() => readSharePayload(JSON.stringify(expanding))).toThrow();
    for (const packet of [
      [[], [[123]]], [[], [["javascript:alert(1)", "Title"]]],
      [[], [["M7lc1UVf-VE", {}, "Artist"]]],
      [[], [["M7lc1UVf-VE", "Title", null, null, null, [999]]]],
      [[], [["M7lc1UVf-VE", "Title", null, null, null, null, "2026"]]],
    ]) expect(() => readSharePayload(JSON.stringify([0, ...packet]))).toThrow();
  });

  it("round-trips Dropbox keys and YouTube artwork through every layout without exporting appearance or activity", () => {
    const youtube = {...song, artwork: "https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg", theme: "light", typography: "modern", playCount: 99};
    const dropbox = {...song, source: "url" as const, url: "https://www.dropbox.com/scl/fi/file-id/노래.mp3?rlkey=key&st=tracking&dl=0", youtubeStart: undefined, youtubeEnd: undefined};
    const legacy = {...dropbox, url: "https://www.dropbox.com/s/old-id/song.mp3?dl=0"};
    for (const payload of sharePayloads([youtube, dropbox, legacy])) {
      expect(payload).not.toContain("dropboxusercontent.com");
      expect(payload).not.toContain("light");
      expect(payload).not.toContain("modern");
      const restored = readSharePayload(payload);
      expect(restored[0].artwork).toBeUndefined();
      expect(restored[1].url).toBe("https://dl.dropboxusercontent.com/scl/fi/file-id/%EB%85%B8%EB%9E%98.mp3?rlkey=key");
      expect(restored[2].url).toBe("https://dl.dropboxusercontent.com/s/old-id/song.mp3");
      for (const track of restored) {
        expect(track).not.toHaveProperty("theme");
        expect(track).not.toHaveProperty("typography");
        expect(track.playCount).toBeUndefined();
      }
    }
  });

  it("rejects old formats and malformed sparse rows or columns", async () => {
    await expect(readShareHash("#share=2j.W10")).rejects.toThrow();
    for (const packet of [[0, [], []], [1, [], [[0]]], [1, [], [[32768, "Title"]]], [1, [], [[3, "M7lc1UVf-VE"]]], [2, [], [["M7lc1UVf-VE"], []]], [2, [], Array.from({length:16}, () => ["M7lc1UVf-VE"])]]) {
      expect(() => readSharePayload(JSON.stringify(packet))).toThrow();
    }
  });

  it("always shares the display title and artist while omitting other unchanged source metadata", async () => {
    const source = createYouTubeTrack("M7lc1UVf-VE", "", {title: "Source title", artist: "Source artist", artwork: "https://example.com/automatic-cover.jpg"});
    const auto = {...source, duration: 123.456, tags: ["Private tag"], favorite: true};
    expect(JSON.parse(sharePayloads([auto])[0])).toEqual([0, [], [["M7lc1UVf-VE", "Source title", "Source artist"]]]);
    for (const payload of sharePayloads([auto])) {
      expect(payload).not.toContain("Private tag");
      const restored = readSharePayload(payload)[0];
      expect(restored).toMatchObject({title: "Source title", artist: "Source artist"});
      expect(restored.userEdits).toEqual({title: "Source title", artist: "Source artist"});
      expect(restored.duration).toBe(0);
      expect(restored.favorite).toBe(false);
      expect(restored.tags).toBeUndefined();
    }
    const edited = {...auto, title: "My title", album: "", year: undefined, initialInfo: {...source.initialInfo!, album: "Source album", year: 2020}};
    const url = new URL(await createShareUrl([edited], "https://example.com/"));
    expect((await readShareHash(url.hash))[0].userEdits).toEqual({title: "My title", artist: "Source artist", album: "", year: null});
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

it("preserves 500 markers and segments in share URLs and exported JSON", async () => {
  const markers = Array.from({ length: 500 }, (_, time) => ({ id: `marker-${time}`, title: `곡 ${time + 1}`, time }));
  const youtubeSegments = markers.map(({ title, time }) => ({ title, start: time, end: time + 1 }));
  const marked = { ...song, youtubeStart: undefined, youtubeEnd: undefined, duration: 500, markers, youtubeSegments };
  const url = new URL(await createShareUrl([marked], "https://example.com/"));
  const [shared] = await readShareHash(url.hash);
  expect(shared.markers?.map(({ title, time }) => ({ title, time }))).toEqual(markers.map(({ title, time }) => ({ title, time })));
  expect(shared.youtubeSegments).toEqual(youtubeSegments);
  expect(importLinkTracks(exportLinkTracks([marked]))[0]).toMatchObject({ markers, youtubeSegments });
});
