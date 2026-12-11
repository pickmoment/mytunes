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
  localStorage.clear();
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
  await act(async () => root.render(<YouTubePlayer media={media} videoId="M7lc1UVf-VE" title={title} dockTarget={{ current: null }} onStop={() => {}} />));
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
it("moves and resizes with the keyboard, persists placement, and switches docking without restarting video", async () => {
  localStorage.setItem("mytunes-youtube-layout", JSON.stringify({x: 100, y: 100, width: 360, height: 203, docked: false}));
  await render();
  await act(async () => options.events.onReady({ target: api }));
  const section = container.querySelector<HTMLElement>(".youtube-panel")!;
  const move = container.querySelector<HTMLButtonElement>('[aria-label="영상 위치 이동"]')!;
  const resize = container.querySelector<HTMLButtonElement>('[aria-label="영상 크기 조절"]')!;
  const before = Number.parseFloat(section.style.top);
  await act(async () => move.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })));
  expect(Number.parseFloat(section.style.top)).toBe(before - 10);
  await act(async () => resize.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
  expect(section.style.width).toBe("350px");
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="영상을 파형 영역에 배치"]')!.click());
  expect(section.dataset.placement).toBe("dock");
  expect(container.querySelector('[aria-label="영상 크기 조절"]')).toBeNull();
  expect(JSON.parse(localStorage.getItem("mytunes-youtube-layout")!).docked).toBe(true);
  expect(api.destroy).not.toHaveBeenCalled();
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="영상 자유 배치"]')!.click());
  expect(section.dataset.placement).toBe("floating");
  expect(section.style.width).toBe("350px");
  expect(api.playVideo).toHaveBeenCalledOnce();
});
it("defaults to the waveform area and returns there after layout reset", async () => {
  await render();
  const section = container.querySelector<HTMLElement>(".youtube-panel")!;
  expect(section.dataset.placement).toBe("dock");
  expect(container.querySelector('[aria-label="영상 크기 조절"]')).toBeNull();
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="영상 자유 배치"]')!.click());
  expect(section.dataset.placement).toBe("floating");
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="영상 위치와 크기 초기화"]')!.click());
  expect(section.dataset.placement).toBe("dock");
  expect(JSON.parse(localStorage.getItem("mytunes-youtube-layout")!).docked).toBe(true);
});
it("supports pointer dragging and resizing while keeping iframe playback intact", async () => {
  localStorage.setItem("mytunes-youtube-layout", JSON.stringify({x: 100, y: 100, width: 360, height: 203, docked: false}));
  await render();
  await act(async () => options.events.onReady({ target: api }));
  const section = container.querySelector<HTMLElement>(".youtube-panel")!;
  const drag = async (label: string, dx: number, dy: number) => {
    const handle = container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
    handle.setPointerCapture = vi.fn();
    handle.hasPointerCapture = vi.fn(() => true);
    handle.releasePointerCapture = vi.fn();
    await act(async () => handle.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, clientX: 100, clientY: 100, button: 0, bubbles: true })));
    expect(section.classList.contains("is-adjusting")).toBe(true);
    await act(async () => handle.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 100 + dx, clientY: 100 + dy, bubbles: true })));
    await act(async () => handle.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, bubbles: true })));
    expect(section.classList.contains("is-adjusting")).toBe(false);
  };
  await drag("영상 위치 이동", -2000, -2000);
  expect(section.style.left).toBe("12px");
  expect(section.style.top).toBe("12px");
  await drag("영상 크기 조절", 100, 50);
  expect(section.style.width).toBe("460px");
  expect(section.style.getPropertyValue("--youtube-video-height")).toBe("253px");
  expect(api.destroy).not.toHaveBeenCalled();
});
