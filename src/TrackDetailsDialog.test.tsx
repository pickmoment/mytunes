// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TrackDetailsDialog from "./TrackDetailsDialog";
import { readYouTubeMetadata } from "./youtube";
import { readInitialTrackInfo } from "./audio";
import type { InitialTrackInfo, Track } from "./types";
import type { TrackPatch } from "./track-updates";

vi.mock("./audio", () => ({ readInitialTrackInfo: vi.fn() }));
vi.mock("./youtube", async (importOriginal) => ({
  ...await importOriginal<typeof import("./youtube")>(),
  readYouTubeMetadata: vi.fn(),
}));
const track: Track = {
  id: "one", title: "Edited", artist: "Artist", album: "", genre: "",
  bpm: 120, bpmSource: "manual", tags: ["Keep"], duration: 12,
  source: "local", format: "WAV", size: 10, favorite: true,
  addedAt: 1, analysis: "done", playCount: 4,
};
const original: InitialTrackInfo = {
  title: "Original", artist: "Original artist", album: "Album", genre: "Pop",
  bpm: 100, bpmSource: "tag", analysis: "done",
};
let root: Root;
let container: HTMLDivElement;
const onSave = vi.fn(async (_id: string, _patch: TrackPatch) => true);
const close = vi.fn();
const notify = vi.fn();
const noop = vi.fn(async () => { });
function render(song = track) {
  root.render(<TrackDetailsDialog key={song.id} track={song} tagSuggestions={[]}
    lyricsLoading={false} historySaving={false} close={close} notify={notify}
    onSave={onSave} onCheckLyrics={noop} onResetPlayCount={noop}
    onAddToPlaylist={noop} onRemove={noop} />);
}
function resetButton() {
  return [...container.querySelectorAll("button")].find((button) => button.textContent?.trim() === "초기화")!;
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("FormData", window.FormData);
  vi.mocked(readInitialTrackInfo).mockResolvedValue(original);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
it("keeps reset changes in the draft until save and preserves user tags", async () => {
  await act(async () => render());
  await act(async () => resetButton().click());
  expect(onSave).not.toHaveBeenCalled();
  expect(container.querySelector<HTMLInputElement>('[name="title"]')!.value).toBe("Original");
  expect(container.querySelector<HTMLInputElement>('[name="tags"]')!.value).toBe("Keep");
  await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(onSave).toHaveBeenCalledWith("one", expect.objectContaining({
    title: "Original", bpm: 100, bpmSource: "tag", tags: ["Keep"], initialInfo: original,
  }));
  expect(close).toHaveBeenCalledOnce();
});

it("previews and saves refreshed URL artwork, lyrics and technical metadata without changing library annotations", async () => {
  const fresh: InitialTrackInfo = { ...original, artwork: "data:image/png;base64,AQID", lyrics: {text: "New lyrics", lines: []}, lyricsStatus: "found", lyricsVersion: 1, duration: 125, format: "MP3", size: 12345 };
  vi.mocked(readInitialTrackInfo).mockResolvedValueOnce(fresh);
  await act(async () => render({...track, source: "url", url: "https://dl.dropboxusercontent.com/s/file/song.mp3"}));
  await act(async () => resetButton().click());
  expect(onSave).not.toHaveBeenCalled();
  expect(container.querySelector('img')?.getAttribute('src')).toBe(fresh.artwork);
  expect(container.textContent).toContain("2:05");
  await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', {bubbles:true,cancelable:true})));
  expect(onSave).toHaveBeenCalledWith("one", expect.objectContaining({...fresh, initialInfo: fresh, tags: ["Keep"]}));
  expect(onSave.mock.calls[0][1]).not.toHaveProperty("favorite");
  expect(onSave.mock.calls[0][1]).not.toHaveProperty("playCount");
});
it("discards a reset result after switching to another track", async () => {
  let resolve!: (info: InitialTrackInfo) => void;
  vi.mocked(readInitialTrackInfo).mockReturnValue(new Promise((done) => { resolve = done; }));
  await act(async () => render());
  await act(async () => resetButton().click());
  await act(async () => render({ ...track, id: "two", title: "Second" }));
  await act(async () => resolve(original));
  expect(container.querySelector<HTMLInputElement>('[name="title"]')!.value).toBe("Second");
  expect(notify).not.toHaveBeenCalled();
  expect(onSave).not.toHaveBeenCalled();
});
it("preserves typed input while live track metadata and history update", async () => {
  await act(async () => render());
  container.querySelector<HTMLInputElement>('[name="title"]')!.value = "Unsaved title";
  await act(async () => render({ ...track, title: "Background update", playCount: 5 }));
  expect(container.querySelector<HTMLInputElement>('[name="title"]')!.value).toBe("Unsaved title");
  expect(container.textContent).toContain("5회 재생");
});

const video: Track = { ...track, source: "youtube", url: "https://youtu.be/M7lc1UVf-VE" };
function refreshVideo() {
  return [...container.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === "YouTube 정보 가져오기")!;
}
it("stages metadata for an existing video and preserves unrelated form edits until save", async () => {
  vi.mocked(readYouTubeMetadata).mockResolvedValue({ title: "Video title", artist: "Channel", artwork: "https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg" });
  await act(async () => render(video));
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>('[name="tags"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Unsaved tag");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  container.querySelector<HTMLInputElement>('[name="album"]')!.value = "Unsaved album";
  await act(async () => refreshVideo().click());
  expect(container.querySelector<HTMLInputElement>('[name="title"]')!.value).toBe("Video title");
  expect(container.querySelector<HTMLInputElement>('[name="artist"]')!.value).toBe("Channel");
  expect(container.querySelector<HTMLInputElement>('[name="album"]')!.value).toBe("Unsaved album");
  expect(onSave).not.toHaveBeenCalled();
  await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(onSave).toHaveBeenCalledWith("one", expect.objectContaining({ title: "Video title", artist: "Channel", artwork: "https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg", album: "Unsaved album", tags: ["Unsaved tag"], initialInfo: expect.objectContaining({ title: "Video title", artist: "Channel" }) }));
});
it("keeps edits made while a video metadata request is pending", async () => {
  let finish!: (metadata: {title: string; artist: string}) => void;
  vi.mocked(readYouTubeMetadata).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await act(async () => render(video));
  await act(async () => refreshVideo().click());
  container.querySelector<HTMLInputElement>('[name="title"]')!.value = "Typed during request";
  await act(async () => finish({ title: "Fetched title", artist: "Channel" }));
  expect(container.querySelector<HTMLInputElement>('[name="title"]')!.value).toBe("Typed during request");
  expect(container.querySelector<HTMLInputElement>('[name="artist"]')!.value).toBe("Channel");
});
it("leaves the draft unchanged if video metadata fetching fails", async () => {
  vi.mocked(readYouTubeMetadata).mockRejectedValueOnce(new Error("Network unavailable"));
  await act(async () => render(video));
  await act(async () => refreshVideo().click());
  expect(container.querySelector<HTMLInputElement>('[name="title"]')!.value).toBe("Edited");
  expect(notify).toHaveBeenLastCalledWith("Network unavailable");
  expect(onSave).not.toHaveBeenCalled();
});

it("keeps marker edits through a metadata reset and saves markers separately from song metadata", async () => {
  const onSaveMarkers = vi.fn(async () => true);
  await act(async () => root.render(<TrackDetailsDialog track={track} tagSuggestions={[]} lyricsLoading={false} historySaving={false} close={close} notify={notify} onSave={onSave} onCheckLyrics={noop} onResetPlayCount={noop} onAddToPlaylist={noop} onRemove={noop} onSaveMarkers={onSaveMarkers} />));
  const button = (text: string) => [...container.querySelectorAll("button")].find(button => button.textContent?.trim() === text)!;
  await act(async () => button("마커 추가").click());
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>('[aria-label="1번 마커 시간"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "5");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => resetButton().click());
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 마커 시간"]')!.value).toBe("5");
  expect(onSaveMarkers).not.toHaveBeenCalled();
  await act(async () => button("마커 저장").click());
  expect(onSaveMarkers).toHaveBeenCalledWith(track.id, [expect.objectContaining({ time: 5 })]);
  expect(onSave).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
});
