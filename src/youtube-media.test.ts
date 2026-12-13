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

describe("YouTube confirmed completion", () => {
  it("accepts a terminal ENDED signal when YouTube only reports a rounded integer duration", () => {
    const { media, api, at, ended } = fullVideo(80);
    api.getPlayerState = () => 0;
    at(79.101); media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
    expect(media.ended).toBe(true);
  });

  it("does not broaden stale end signals near a rounded end while the iframe is still playing", () => {
    const { media, at, ended } = fullVideo(80);
    at(79.101); media.changeState(0);
    expect(ended).not.toHaveBeenCalled();
    expect(media.ended).toBe(false);
  });

  it("does not finish when a precise duration correction puts the clock at the end", () => {
    const { media, api, at, ended } = fullVideo(80);
    api.getDuration = () => 79.101;
    at(79.101); media.poll();
    expect(media.duration).toBe(79.101);
    expect(ended).not.toHaveBeenCalled();
    expect(media.ended).toBe(false);
    media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
  });

  it.each([79, 80])("replaces rounded preload metadata %s with the precise content duration and keeps it across a Shorts replay", rounded => {
    let clock = 0;
    const timer = vi.spyOn(performance, "now").mockImplementation(() => clock);
    try {
      const { api, at } = setup();
      let state = 3, duration = rounded;
      at(0);
      api.getDuration = () => duration;
      api.getPlayerState = () => state;
      const media = new YouTubeMedia("reported-short");
      const ended = vi.fn();
      media.addEventListener("ended", ended);
      media.attach(api);
      expect(media.duration).toBe(rounded);
      duration = 79.101; state = 1;
      media.changeState(1);
      expect(media.duration).toBe(79.101);
      const sample = (time: number, nextState = 1) => {
        clock += 250; at(time); state = nextState; media.changeState(nextState);
      };
      for (let time = 76; time <= 79; time += 0.25) sample(time);
      expect(ended).not.toHaveBeenCalled();
      duration = rounded;
      sample(0, 3);
      expect(media.duration).toBe(79.101);
      expect(ended).not.toHaveBeenCalled();
      duration = 79.101;
      sample(0.1);
      expect(ended).not.toHaveBeenCalled();
      sample(0.35);
      expect(ended).toHaveBeenCalledOnce();
    } finally { timer.mockRestore(); }
  });

  it("confirms the reported Shorts buffering/replay sequence without an ENDED callback exactly once", () => {
    let clock = 0;
    const timer = vi.spyOn(performance, "now").mockImplementation(() => clock);
    try {
      const { media, api, at, ended } = fullVideo(79.101);
      let state = 1;
      api.getPlayerState = () => state;
      const sample = (time: number, nextState = 1) => {
        clock += 250; at(time); state = nextState; media.changeState(nextState);
      };
      for (let time = 76; time <= 79; time += 0.25) sample(time);
      expect(ended).not.toHaveBeenCalled();
      sample(0, 3);
      sample(0.1);
      expect(ended).not.toHaveBeenCalled();
      sample(0.35);
      expect(ended).toHaveBeenCalledOnce();
      expect(media.currentTime).toBe(79.101);
      sample(0.6); media.poll(); media.changeState(0);
      expect(ended).toHaveBeenCalledOnce();
      expect(api.pauseVideo).toHaveBeenCalled();
    } finally { timer.mockRestore(); }
  });

  it.each(["seek", "pause", "rate", "detach"] as const)("discards natural tail evidence after %s", action => {
    let clock = 0;
    const timer = vi.spyOn(performance, "now").mockImplementation(() => clock);
    try {
      const { media, api, at, ended } = fullVideo(79.101);
      const sample = (time: number) => { clock += 250; at(time); media.poll(); };
      for (let time = 76; time <= 79; time += 0.25) sample(time);
      if (action === "seek") media.currentTime = 0;
      if (action === "pause") media.pause();
      if (action === "rate") media.changeRate();
      if (action === "detach") { media.detach(); api.getVideoData = () => ({ video_id: "aqz-KE-bpKQ" }); }
      sample(0); sample(0.1); sample(0.35);
      expect(ended).not.toHaveBeenCalled();
    } finally { timer.mockRestore(); }
  });

  it("waits for ENDED even when the sampled clock reaches the duration", () => {
    const { media, at, ended } = fullVideo();
    at(76); media.poll(); media.poll();
    expect(ended).not.toHaveBeenCalled();
    media.changeState(0); media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
    expect(media.currentTime).toBe(76);
    expect(media.ended).toBe(true);
  });

  it("does not treat a near-end iframe seek or clock wrap as completion", () => {
    const { media, at, ended } = fullVideo();
    at(75.8); media.poll();
    at(0.1); media.changeState(1); media.poll(); media.changeState(0);
    expect(ended).not.toHaveBeenCalled();
    expect(media.currentTime).toBe(0.1);
    expect(media.ended).toBe(false);
  });

  it("allows explicit replay after confirmed completion", async () => {
    const { media, api, at, ended } = fullVideo();
    at(76); media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
    await media.play();
    media.changeState(1); media.poll();
    expect(api.seekTo).toHaveBeenLastCalledWith(0, true);
    expect(media.ended).toBe(false);
    expect(ended).toHaveBeenCalledOnce();
  });

  it("accepts a real ENDED signal after the iframe resets its clock at completion", () => {
    const { media, api, at, ended } = fullVideo();
    at(75.8); media.poll();
    api.getPlayerState = () => 0;
    at(0.1); media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
    expect(media.currentTime).toBe(76);
  });

  it("ignores nonfinite and out-of-range clock samples instead of publishing the end position", () => {
    const { media, at, ended } = fullVideo();
    at(20); media.poll();
    for (const time of [NaN, Infinity, -1, 500]) { at(time); media.poll(); }
    expect(media.currentTime).toBe(20);
    expect(ended).not.toHaveBeenCalled();
  });

  it("ignores mid-content ENDED signals and temporary duration changes", () => {
    const { media, api, at, ended } = fullVideo(300);
    at(80); media.poll();
    api.getDuration = () => 30;
    media.poll(); media.changeState(0);
    expect(media.duration).toBe(300);
    expect(media.currentTime).toBe(80);
    expect(media.ended).toBe(false);
    expect(ended).not.toHaveBeenCalled();
    api.getDuration = () => 300;
    at(300); media.changeState(0);
    expect(ended).toHaveBeenCalledOnce();
  });

  it("ignores clocks and end events from a different video on a reused iframe", () => {
    const { media, api, at, ended } = fullVideo();
    api.getVideoData = () => ({video_id: "aqz-KE-bpKQ"});
    at(76); media.poll(); media.changeState(0);
    expect(ended).not.toHaveBeenCalled();
    expect(media.currentTime).toBe(0);
  });

  it("does not finish a segment at a temporarily shortened video duration", () => {
    const { media, api, at } = setup();
    const ended = vi.fn();
    media.addEventListener("ended", ended);
    media.changeState(1);
    api.getDuration = () => 38;
    at(38); media.poll(); media.changeState(0);
    expect(media.duration).toBe(15);
    expect(ended).not.toHaveBeenCalled();
    api.getDuration = () => 300;
    at(45); media.poll();
    expect(ended).toHaveBeenCalledOnce();
  });
});
