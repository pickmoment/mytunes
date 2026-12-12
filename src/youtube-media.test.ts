import { describe, expect, it, vi } from "vitest";
import { YouTubeMedia } from "./youtube-media";
function setup() {
  let time = 0;
  const api = {
    loadVideoById: vi.fn(), cueVideoById: vi.fn(), getVideoData: () => ({video_id: "M7lc1UVf-VE"}),
    playVideo: vi.fn(), pauseVideo: vi.fn(), seekTo: vi.fn((value: number) => { time = value; }),
    getCurrentTime: () => time, getDuration: () => 300, getPlayerState: () => 1,
    setVolume: vi.fn(), mute: vi.fn(), unMute: vi.fn(), setPlaybackRate: vi.fn(),
    getPlaybackRate: () => 1, getAvailablePlaybackRates: () => [1], destroy: vi.fn(),
  };
  const media = new YouTubeMedia("segment", 30, 45);
  media.attach(api);
  return { media, api, at: (value: number) => { time = value; } };
}
describe("YouTube segment transport", () => {
  it("uses a relative timeline while seeking within the original video", () => {
    const { media, api, at } = setup();
    expect(api.seekTo).toHaveBeenCalledWith(30, true);
    expect(media.duration).toBe(15);
    expect(media.currentTime).toBe(0);
    at(35); media.poll();
    expect(media.currentTime).toBe(5);
    media.currentTime = 8;
    expect(api.seekTo).toHaveBeenLastCalledWith(38, true);
    media.poll();
    expect(media.currentTime).toBe(8);
  });
  it("ends once at the boundary and supports replay without ending again on a stale time", async () => {
    const { media, api, at } = setup();
    const ended = vi.fn();
    media.addEventListener("ended", ended);
    media.changeState(1);
    at(45); media.poll(); media.poll(); media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
    expect(api.pauseVideo).toHaveBeenCalled();
    expect(media.ended).toBe(true);
    expect(media.currentTime).toBe(15);
    api.seekTo.mockImplementation(() => {});
    await media.play();
    media.changeState(1);
    media.poll();
    expect(ended).toHaveBeenCalledOnce();
    expect(api.seekTo).toHaveBeenLastCalledWith(30, true);
    at(30); media.poll();
    expect(media.currentTime).toBe(0);
    expect(media.ended).toBe(false);
  });
  it("publishes stable clock snapshots and prevents seeking before the segment", () => {
    const { media, api, at } = setup();
    at(32); media.poll();
    at(33);
    expect(media.currentTime).toBe(2);
    expect(media.currentTime).toBe(2);
    media.poll();
    expect(media.currentTime).toBe(3);
    media.changeState(1);
    at(4); media.poll();
    expect(api.seekTo).toHaveBeenLastCalledWith(30, true);
    expect(media.currentTime).toBe(0);
  });
  it("reports a segment beyond the available video and clamps an oversized end", () => {
    const { api } = setup();
    const invalid = new YouTubeMedia("invalid", 400, 500);
    const error = vi.fn(); invalid.addEventListener("error", error); invalid.attach(api);
    expect(error).toHaveBeenCalledOnce();
    expect(invalid.errorMessage).toContain("영상");
    const oversized = new YouTubeMedia("oversized", 290, 400); oversized.attach(api);
    expect(oversized.duration).toBe(10);
  });

  it("loads a full video without retaining the previous segment's end, ignoring stale end messages", () => {
    const {api, at} = setup();
    const full = new YouTubeMedia("full");
    const ended = vi.fn();
    full.addEventListener("ended", ended);
    full.attach(api, "M7lc1UVf-VE");
    expect(api.loadVideoById).toHaveBeenCalledWith({videoId: "M7lc1UVf-VE", startSeconds: 0});
    at(300); full.poll(); full.changeState(0);
    expect(full.duration).toBe(0);
    expect(ended).not.toHaveBeenCalled();
    full.changeState(1); full.changeState(0);
    expect(ended).not.toHaveBeenCalled();
    at(0); full.changeState(1);
    expect(full.readyState).toBe(4);
    expect(full.currentTime).toBe(0);
    at(300); full.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
  });

  it("applies seeks and playback preferences to the new video after loading completes", () => {
    const {api, at} = setup();
    api.seekTo.mockClear();
    api.getAvailablePlaybackRates = () => [1, 1.5, 2];
    const next = new YouTubeMedia("next", 10, 20);
    next.volume = .4; next.muted = true; next.playbackRate = 1.5;
    next.attach(api, "M7lc1UVf-VE");
    next.currentTime = 5;
    expect(api.seekTo).not.toHaveBeenCalled();
    at(10); next.changeState(1);
    expect(api.seekTo).toHaveBeenLastCalledWith(15, true);
    expect(next.currentTime).toBe(5);
    expect(api.setVolume).toHaveBeenLastCalledWith(40);
    expect(api.mute).toHaveBeenCalled();
    expect(api.setPlaybackRate).toHaveBeenLastCalledWith(1.5);
  });
});

function fullVideo(duration = 76) {
  const { api, at } = setup();
  at(0);
  api.getDuration = () => duration;
  const media = new YouTubeMedia("short");
  media.attach(api);
  media.changeState(1);
  const ended = vi.fn();
  media.addEventListener("ended", ended);
  return { media, api, at, ended };
}

describe("YouTube automatic replay boundaries", () => {
  it("ends a full video at its duration even if the iframe never emits ENDED", () => {
    const { media, at, ended } = fullVideo();
    at(75.5); media.poll();
    expect(ended).not.toHaveBeenCalled();
    at(76); media.poll(); media.poll(); media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
    expect(media.currentTime).toBe(76);
    expect(media.ended).toBe(true);
  });

  it("detects a near-end to beginning wrap without duplicating completion or accepting automatic replay", () => {
    const { media, api, at, ended } = fullVideo();
    const playing = vi.fn();
    media.addEventListener("playing", playing);
    at(75.8); media.poll();
    at(0.1); media.changeState(1);
    media.poll(); media.changeState(1); media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
    expect(playing).not.toHaveBeenCalled();
    expect(api.pauseVideo).toHaveBeenCalled();
    expect(media.currentTime).toBe(76);
    expect(media.ended).toBe(true);
  });

  it("allows explicit replay and distinguishes app seeks from an automatic wrap", async () => {
    const { media, api, at, ended } = fullVideo();
    at(75.8); media.poll();
    media.currentTime = 0;
    media.poll(); media.changeState(1);
    expect(ended).not.toHaveBeenCalled();
    at(76); media.poll();
    expect(ended).toHaveBeenCalledOnce();
    await media.play();
    media.changeState(1); media.poll();
    expect(api.seekTo).toHaveBeenLastCalledWith(0, true);
    expect(media.ended).toBe(false);
    expect(ended).toHaveBeenCalledOnce();
  });

  it("does not confuse an ordinary backward jump or a paused clock with a completed video", () => {
    const { media, at, ended } = fullVideo();
    at(30); media.poll(); at(0.1); media.poll();
    expect(ended).not.toHaveBeenCalled();
    at(75.8); media.poll();
    media.pause();
    at(76); media.poll();
    expect(ended).not.toHaveBeenCalled();
    media.changeState(2);
    at(0.1); media.changeState(1);
    expect(ended).not.toHaveBeenCalled();
    at(75.8); media.poll(); at(0.1); media.poll();
    expect(ended).toHaveBeenCalledOnce();
  });

  it("ignores wraps while duration is unknown or changes, such as a live stream", () => {
    const { media, api, at, ended } = fullVideo(0);
    at(75.8); media.poll(); at(0.1); media.poll();
    expect(ended).not.toHaveBeenCalled();
    api.getDuration = () => 76;
    at(75.8); media.poll();
    api.getDuration = () => 90;
    at(0.1); media.poll();
    expect(ended).not.toHaveBeenCalled();
  });
});
