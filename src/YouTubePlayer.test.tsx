// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import YouTubePlayer from "./YouTubePlayer";
import { YouTubeMedia, type YouTubeAPIPlayer } from "./youtube-media";

let root: Root;
let container: HTMLDivElement;
let options: ConstructorParameters<NonNullable<typeof window.YT>["Player"]>[1];
let api: YouTubeAPIPlayer;
let media: YouTubeMedia;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
  media = new YouTubeMedia("video");
  api = {
    playVideo: vi.fn(), pauseVideo: vi.fn(), seekTo: vi.fn(),
    getCurrentTime: () => 0, getDuration: () => 120, getPlayerState: () => 1,
    setVolume: vi.fn(), mute: vi.fn(), unMute: vi.fn(), setPlaybackRate: vi.fn(),
    getPlaybackRate: () => 1, getAvailablePlaybackRates: () => [1], destroy: vi.fn(),
  };
  window.YT = {
    Player: class {
      constructor(element: HTMLElement, config: typeof options) {
        options = config;
        element.replaceWith(document.createElement("iframe"));
        return api;
      }
    } as unknown as NonNullable<typeof window.YT>["Player"],
  };
});
afterEach(async () => {
  await act(async () => root.unmount());
  delete window.YT;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function render(title = "My video") {
  await act(async () => root.render(<YouTubePlayer media={media} videoId="M7lc1UVf-VE" title={title} onStop={() => {}} />));
}
it("keeps a visible iframe, handles autoplay blocking, and does not recreate playback when the title changes", async () => {
  await render();
  await act(async () => options.events.onReady({ target: api }));
  expect(api.playVideo).toHaveBeenCalledOnce();
  expect(container.querySelector("iframe")?.title).toBe("YouTube 영상: My video");
  await act(async () => options.events.onAutoplayBlocked());
  expect(media.paused).toBe(true);
  expect(container.textContent).toContain("영상의 재생 버튼");
  await render("Renamed video");
  expect(api.destroy).not.toHaveBeenCalled();
  expect(container.querySelector("iframe")?.title).toBe("YouTube 영상: Renamed video");
});
it("explains embed errors and destroys the old player when retrying", async () => {
  await render();
  await act(async () => options.events.onReady({ target: api }));
  await act(async () => options.events.onError({ data: 150 }));
  expect(container.textContent).toContain("외부 재생이 허용되지");
  expect(container.querySelector("a")?.href).toContain("youtube.com/watch?v=M7lc1UVf-VE");
  const retry = [...container.querySelectorAll("button")].find((button) => button.textContent === "다시 시도")!;
  await act(async () => retry.click());
  expect(api.destroy).toHaveBeenCalledOnce();
  await act(async () => options.events.onReady({ target: api }));
  expect(media.readyState).toBe(4);
});
it("offers recovery when the iframe never becomes ready and ignores callbacks after unmount", async () => {
  await render();
  const oldEvents = options.events;
  await act(async () => vi.advanceTimersByTime(20000));
  expect(container.textContent).toContain("영상을 불러오지 못했어요");
  await act(async () => root.render(null));
  await act(async () => oldEvents.onReady({ target: api }));
  expect(api.playVideo).not.toHaveBeenCalled();
  expect(api.destroy).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
