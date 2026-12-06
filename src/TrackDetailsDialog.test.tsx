// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TrackDetailsDialog from "./TrackDetailsDialog";
import { readInitialTrackInfo } from "./audio";
import type { InitialTrackInfo, Track } from "./types";

vi.mock("./audio", () => ({ readInitialTrackInfo: vi.fn() }));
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
const onSave = vi.fn(async () => true);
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
