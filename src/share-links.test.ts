import { afterEach, describe, expect, it, vi } from "vitest";
import { createShareUrl, readShareHash } from "./share-links";
import { createYouTubeTrack } from "./youtube";
const song = { ...createYouTubeTrack("M7lc1UVf-VE", "한글 🎵 제목"), artist: "채널", tags: ["공부"], youtubeStart: 10, youtubeEnd: 20, duration: 10 };
afterEach(() => vi.unstubAllGlobals());
describe("shareable music URLs", () => {
  it("round-trips Unicode metadata and video segments while preserving the app's hosting path", async () => {
    const url = new URL(await createShareUrl([song], "https://pickmoment.github.io/mytunes/?from=test#old"));
    expect(url.origin + url.pathname).toBe("https://pickmoment.github.io/mytunes/");
    expect(url.search).toBe("");
    expect(url.hash).toMatch(/^#share=1[gj]\.[\w-]+$/);
    const tracks = await readShareHash(url.hash);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({title: song.title, artist: song.artist, youtubeStart: 10, youtubeEnd: 20, duration: 10, tags: ["공부"]});
    expect(tracks[0].id).not.toBe(song.id);
  });
  it("supports the uncompressed fallback and excludes embedded images and duplicate tracks", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const url = new URL(await createShareUrl([{...song, artwork: "data:image/png;base64,YWJj"}, song], "https://example.com/app/"));
    expect(url.hash).toContain("1j.");
    const tracks = await readShareHash(url.hash);
    expect(tracks).toHaveLength(1);
    expect(tracks[0].artwork).toBeUndefined();
  });
  it.each(["#share=bad", "#share=99.abc", "#share=1g.bm90LWd6aXA", "#share=1j.bm90LWpzb24", "#share="])("rejects a damaged or unsupported URL %s", async hash => {
    await expect(readShareHash(hash)).rejects.toThrow();
  });
  it("refuses excessively long links and empty selections", async () => {
    await expect(createShareUrl([], "https://example.com/")).rejects.toThrow("선택");
    vi.stubGlobal("CompressionStream", undefined);
    await expect(createShareUrl(Array.from({length: 30}, (_, i) => ({...song, title: `Song ${i}`})), "https://example.com/")).rejects.toThrow("곡 수를 줄이거나");
  });
  it("limits decompressed data before parsing", async () => {
    const bytes = new Uint8Array(await new Response(new Blob(["a".repeat(300000)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    await expect(readShareHash(`#share=1g.${encoded}`)).rejects.toThrow("공유 링크를 읽지 못했어요");
  });
});
