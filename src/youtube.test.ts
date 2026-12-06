import { afterEach, describe, expect, it, vi } from "vitest";
import { createYouTubeTrack, readYouTubeMetadata, youtubeVideoId } from "./youtube";
const id = "M7lc1UVf-VE";
describe("YouTube video URLs", () => {
  it.each([
    `https://www.youtube.com/watch?v=${id}&list=PL123&t=12`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=shared`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
  ])("extracts a video from %s", (url) => expect(youtubeVideoId(url)).toBe(id));
  it.each([
    "https://youtube.com/playlist?list=PL123", "https://youtube.com/@channel",
    "https://youtube.com/watch?v=bad", `https://youtube.com.evil.test/watch?v=${id}`,
    `https://evil.test/youtu.be/${id}`, `javascript:${id}`, "not a url",
  ])("rejects unsupported or misleading URL %s", (url) => expect(youtubeVideoId(url)).toBeUndefined());
  it("creates a canonical, persistable track without requesting audio analysis", () => {
    const track = createYouTubeTrack(id, "  My video  ");
    expect(track).toMatchObject({
      title: "My video", url: `https://www.youtube.com/watch?v=${id}`,
      source: "youtube", analysis: "unavailable", lyricsStatus: "none",
      initialInfo: { title: "My video", analysis: "unavailable" },
    });
    expect(track.blob).toBeUndefined();
    expect(createYouTubeTrack(id, "").title).toContain(id);
  });
});

afterEach(() => vi.unstubAllGlobals());
describe("YouTube oEmbed metadata", () => {
  const response = { title: "  A video  ", author_name: "A channel", thumbnail_url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, html: "<iframe>unused</iframe>" };
  it("uses the official endpoint and maps the channel and thumbnail without embedding returned HTML", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(response)));
    vi.stubGlobal("fetch", fetcher);
    const metadata = await readYouTubeMetadata(id);
    const endpoint = new URL(String(fetcher.mock.calls[0][0]));
    expect(endpoint.origin + endpoint.pathname).toBe("https://www.youtube.com/oembed");
    expect(endpoint.searchParams.get("url")).toBe(`https://www.youtube.com/watch?v=${id}`);
    expect(fetcher.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(metadata).toEqual({ title: "A video", artist: "A channel", artwork: response.thumbnail_url });
    expect(createYouTubeTrack(id, "", metadata)).toMatchObject({ ...metadata, initialInfo: { title: "A video", artist: "A channel" } });
    expect(createYouTubeTrack(id, "Custom title", metadata).title).toBe("Custom title");
  });
  it.each([null, {}, { title: "", author_name: "Channel" }, { title: "Title", author_name: 12 }])("rejects incomplete response %s", async (data) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(data))));
    await expect(readYouTubeMetadata(id)).rejects.toThrow();
  });
  it("reports unavailable videos", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Not Found", { status: 404 })));
    await expect(readYouTubeMetadata(id)).rejects.toThrow("비공개·삭제");
  });
  it.each(["javascript:alert(1)", "https://example.com/image.jpg", "https://ytimg.com.evil.test/image.jpg"])('omits an unexpected thumbnail URL %s', async (thumbnail_url) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...response, thumbnail_url }))));
    expect(await readYouTubeMetadata(id)).toEqual({ title: "A video", artist: "A channel", artwork: undefined });
  });
});
