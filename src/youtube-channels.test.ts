// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CHANNELS_STORAGE_KEY, channelIdentity, channelTracks, channelVideoTrack, isChannelTrack, loadYouTubeChannels, parseYouTubeChannel, readChannelUploads, saveYouTubeChannels } from "./youtube-channels";

const id = "UCabcdefghijklmnopqrstuv";
beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

it("gives channel videos stable IDs in a separate namespace and deduplicates the latest feed", () => {
  const video = { id: "M7lc1UVf-VE", title: "Song", artist: "Music", publishedAt: "2026-12-12" };
  const track = channelVideoTrack(video);
  expect(track.id).toBe(channelVideoTrack(video).id);
  expect(track.source).toBe("youtube");
  expect(track.url).toBe("https://www.youtube.com/watch?v=M7lc1UVf-VE");
  expect(isChannelTrack(track)).toBe(true);
  expect(isChannelTrack({ ...track, id: "library-copy" })).toBe(false);
  expect(channelTracks([{ url: "https://www.youtube.com/@music", name: "Music", videos: [video, video] }])).toHaveLength(1);
});

it("normalizes handles and channel tabs while preserving case-sensitive channel IDs", () => {
  expect(parseYouTubeChannel("https://m.youtube.com/@music/videos?view=0")).toEqual(parseYouTubeChannel("@music"));
  expect(parseYouTubeChannel("@음악채널").name).toBe("@음악채널");
  expect(parseYouTubeChannel("@음악").name).toBe("@음악");
  expect(channelIdentity(parseYouTubeChannel("@MUSIC"))).toBe(channelIdentity(parseYouTubeChannel("@music")));
  expect(channelIdentity(parseYouTubeChannel(`https://youtube.com/channel/${id}`))).toBe(id);
});

it.each(["https://youtube.com.evil.test/@music", "javascript:alert(1)", "https://youtube.com/watch?v=M7lc1UVf-VE", "https://youtu.be/M7lc1UVf-VE", "https://evil.test@youtube.com/@music", "https://youtube.com/c/oldname", "https://youtube.com/@music%2Fwatch"])("rejects non-channel address %s", input => {
  expect(() => parseYouTubeChannel(input)).toThrow();
});

it("stores only channel data separately and rejects damaged stored data", () => {
  localStorage.setItem("existing-library", "untouched");
  const channel = { ...parseYouTubeChannel("@music"), name: "Music", videos: [
    { id: "M7lc1UVf-VE", title: "Song", artist: "Music", publishedAt: "2026-12-12T00:00:00Z" },
    { id: "bad", title: "Invalid", artist: "Music", publishedAt: "" },
  ] };
  saveYouTubeChannels([channel, channel]);
  expect(loadYouTubeChannels()).toHaveLength(1);
  expect(loadYouTubeChannels()[0].videos).toHaveLength(1);
  expect(localStorage.getItem("existing-library")).toBe("untouched");
  localStorage.setItem(CHANNELS_STORAGE_KEY, "{}");
  expect(() => loadYouTubeChannels()).toThrow();
});

it("resolves a handle, reads its uploads playlist, and filters private or duplicate videos", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ items: [{ id, snippet: { title: "Music" }, contentDetails: { relatedPlaylists: { uploads: "UUplaylist" } } }] })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ items: [
      { snippet: { title: "New song", resourceId: { videoId: "M7lc1UVf-VE" }, publishedAt: "2026-01-01" }, contentDetails: { videoPublishedAt: "2026-12-12" }, status: { privacyStatus: "public" } },
      { snippet: { title: "Duplicate", resourceId: { videoId: "M7lc1UVf-VE" } }, status: { privacyStatus: "public" } },
      { snippet: { title: "Private", resourceId: { videoId: "aqz-KE-bpKQ" } }, status: { privacyStatus: "private" } },
    ] })));
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  const result = await readChannelUploads(parseYouTubeChannel("@music"), "test-key", signal);
  expect(new URL(fetcher.mock.calls[0][0]).searchParams.get("forHandle")).toBe("@music");
  expect(new URL(fetcher.mock.calls[1][0]).searchParams.get("playlistId")).toBe("UUplaylist");
  expect(result.channel.channelId).toBe(id);
  expect(result.videos).toEqual([{ id: "M7lc1UVf-VE", title: "New song", artist: "Music", publishedAt: "2026-12-12" }]);
});

it("reports missing keys and quota failures without exposing the key", async () => {
  const channel = parseYouTubeChannel("@music");
  const signal = new AbortController().signal;
  await expect(readChannelUploads(channel, "", signal)).rejects.toThrow("API 키");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 403 })));
  await expect(readChannelUploads(channel, "secret-key", signal)).rejects.toThrow("할당량");
});
