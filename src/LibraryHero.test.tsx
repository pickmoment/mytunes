// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LibraryHero from "./LibraryHero";
import type { Track } from "./types";
import type { PlaybackMedia } from "./youtube-media";

const song = {
  id: "mix", title: "Summer mix", artist: "Artist", album: "Live", duration: 90,
  artwork: "https://example.test/cover.jpg", markers: [{ id: "intro", time: 10, title: "Intro" }],
} as Track;
let root: Root;
let container: HTMLDivElement;
const media = Object.assign(new EventTarget(), { dataset: { trackId: song.id }, currentTime: 0 }) as PlaybackMedia;
const getMedia = () => media;
const onAdd = vi.fn();
function render(track?: Track) {
  return act(async () => root.render(<LibraryHero track={track}
    getMedia={getMedia} trackCount={10} bpmCount={6} playlistCount={2} addDisabled={false} onAdd={onAdd} />));
}
const toggle = () => container.querySelector<HTMLButtonElement>('[aria-label="현재 곡 정보 표시"]')!;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  media.currentTime = 0;
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("switches from the library summary to the whole current-track view and follows playback", async () => {
  await render(song);
  expect(toggle().getAttribute("aria-pressed")).toBe("false");
  expect(container.querySelector('[aria-label="라이브러리 요약"]')).not.toBeNull();
  await act(async () => toggle().click());
  expect(toggle().getAttribute("aria-pressed")).toBe("true");
  expect(container.querySelector('[aria-label="라이브러리 요약"]')).toBeNull();
  expect(container.querySelector("h1")?.textContent).toBe(song.title);
  expect(container.querySelector(".hero-track-backdrop")?.getAttribute("src")).toBe(song.artwork);
  expect(container.querySelector("h1")?.nextElementSibling?.textContent).toBe("Artist");
  await act(async () => {
    media.currentTime = 20;
    media.dispatchEvent(new Event("timeupdate"));
  });
  expect(container.querySelector(".hero-track-marker")?.textContent).toBe("Intro");
  expect(container.querySelector(".hero-track-title")?.nextElementSibling?.className).toBe("hero-track-marker");
  expect(container.querySelector(".hero-track")?.textContent).not.toContain("0:20");
  await render({ ...song, id: "next", title: "Next track" });
  expect(container.querySelector("h1")?.textContent).toBe("Next track");
  expect(container.querySelector(".hero-track-marker")).toBeNull();
  await act(async () => toggle().click());
  expect(container.querySelector('[aria-label="라이브러리 요약"]')).not.toBeNull();
});

it("remembers the view while remaining usable when no track is selected", async () => {
  await render();
  await act(async () => toggle().click());
  expect(container.querySelector("h1")?.textContent).toBe("선택된 곡이 없어요");
  const add = [...container.querySelectorAll("button")].find(button => button.textContent === "음악 추가")!;
  await act(async () => add.click());
  expect(onAdd).toHaveBeenCalledOnce();
  await act(async () => root.render(null));
  await render(song);
  expect(toggle().getAttribute("aria-pressed")).toBe("true");
  expect(container.querySelector("h1")?.textContent).toBe(song.title);
});

it("scrolls only overflowing text and stops when it fits after resizing", async () => {
  let available = 70;
  const resizeCallbacks: Array<() => void> = [];
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resizeCallbacks.push(callback); }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const width = this.classList.contains("hero-scroll-text") ? available : (this.textContent?.length ?? 0) * 8;
    return new DOMRect(0, 0, width, 16);
  });
  await render({ ...song, title: "A long title" });
  await act(async () => toggle().click());
  const title = container.querySelector<HTMLElement>("h1 .hero-scroll-text")!;
  const artist = container.querySelector<HTMLElement>(".hero-track-artist .hero-scroll-text")!;
  expect(title.hasAttribute("data-overflow")).toBe(true);
  expect(title.style.getPropertyValue("--hero-scroll-offset")).toBe("-26px");
  expect(artist.hasAttribute("data-overflow")).toBe(false);
  available = 100;
  await act(async () => resizeCallbacks.forEach(callback => callback()));
  expect(title.hasAttribute("data-overflow")).toBe(false);
  expect(title.hasAttribute("tabindex")).toBe(false);
});
