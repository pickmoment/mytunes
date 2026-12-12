// @vitest-environment happy-dom
import { beforeEach, expect, it } from "vitest";
import { CHANNELS_STORAGE_KEY, channelVideoTrack, saveYouTubeChannels } from "./youtube-channels";
import { loadChannelPlaybackTracks, loadSavedChannelVideos, SAVED_CHANNEL_VIDEOS_KEY, saveChannelVideos } from "./saved-channel-videos";

const video = { id: "M7lc1UVf-VE", title: "저장한 영상", artist: "음악 채널", publishedAt: "2026-12-12" };
beforeEach(() => localStorage.clear());

it("persists more than the feed's 20 videos, strips unrelated fields and deduplicates by video ID", () => {
  const videos = Array.from({ length: 25 }, (_, i) => ({ ...video, id: `video${String(i).padStart(6, "0")}` }));
  saveChannelVideos([...videos, { ...video, apiKey: "private-key" } as typeof video, video]);
  expect(loadSavedChannelVideos()).toHaveLength(26);
  expect(localStorage.getItem(SAVED_CHANNEL_VIDEOS_KEY)).not.toContain("private-key");
});

it("restores saved-only tracks for the common player even without a registered channel", () => {
  saveChannelVideos([video]);
  expect(loadChannelPlaybackTracks()).toEqual([channelVideoTrack(video)]);
  saveYouTubeChannels([{ url: "https://www.youtube.com/@music", name: "Music", videos: [{ ...video, title: "Updated title" }] }]);
  expect(loadChannelPlaybackTracks()).toHaveLength(1);
  expect(loadChannelPlaybackTracks()[0].title).toBe("Updated title");
  localStorage.setItem(CHANNELS_STORAGE_KEY, "broken");
  expect(loadChannelPlaybackTracks()).toEqual([channelVideoTrack(video)]);
});

it.each(["null", "{}", "[null]", '[{"id":"invalid"}]', "broken"])("reports damaged saved metadata without rewriting it: %s", raw => {
  localStorage.setItem(SAVED_CHANNEL_VIDEOS_KEY, raw);
  expect(() => loadSavedChannelVideos()).toThrow();
  expect(localStorage.getItem(SAVED_CHANNEL_VIDEOS_KEY)).toBe(raw);
});
