// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TrackDetailsDialog from "./TrackDetailsDialog";
import { readYouTubeMetadata } from "./youtube";
import { readInitialTrackInfo } from "./audio";
import type { InitialTrackInfo, Track } from "./types";
import type { TrackDetailsPatch } from "./track-updates";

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
const onSave = vi.fn(async (_id: string, _patch: TrackDetailsPatch) => true);
const close = vi.fn();
const notify = vi.fn();
const noop = vi.fn(async () => { });
const onCreateSegments = vi.fn(async () => true);
function render(song = track) {
  root.render(<TrackDetailsDialog key={song.id} track={song} tagSuggestions={[]}
    lyricsLoading={false} historySaving={false} close={close} notify={notify}
    onSave={onSave} onCheckLyrics={noop} onResetPlayCount={noop}
    onAddToPlaylist={noop} onRemove={noop} onCreateSegments={onCreateSegments} />);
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
it("copies the source URL from the button next to the original link", async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Denied"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await act(async () => render());
  expect(button("링크 복사")).toBeUndefined();

  await act(async () => render({ ...video, id: "video", url: `${video.url}?t=5` }));
  const source = container.querySelector<HTMLAnchorElement>('[aria-label="음악 원본 링크 열기"]')!;
  const copy = button("링크 복사");
  expect(copy.nextElementSibling).toBe(source);
  await act(async () => copy.click());
  expect(writeText).toHaveBeenCalledExactlyOnceWith(`${video.url}?t=5`);
  expect(source.getAttribute("href")).toBe(`${video.url}?t=5`);
  expect(notify).toHaveBeenLastCalledWith("원본 링크를 복사했어요.");

  await act(async () => copy.click());
  expect(notify).toHaveBeenLastCalledWith("원본 링크를 복사하지 못했어요.");
  expect(onSave).not.toHaveBeenCalled();
});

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


function button(label: string) {
  return [...container.querySelectorAll("button")].find(button => button.textContent?.trim() === label)!;
}
async function editMarker(label: string, value: string) {
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit() {
  await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
}

it("saves metadata, imported markers and segments made from those unsaved markers in one submission", async () => {
  await act(async () => render(video));
  container.querySelector<HTMLInputElement>('[name="title"]')!.value = "New mix";
  const openImport = button("텍스트에서 마커 가져오기");
  await act(async () => openImport.click());
  expect(container.querySelector('.track-details')?.closest('.modal-backdrop')?.getAttribute('aria-hidden')).toBe('true');
  await act(async () => {
    const input = container.querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "0:01 First\n0:05 Second");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("마커 추출").click());
  expect(container.querySelector("textarea")).toBeNull();
  expect(document.activeElement).toBe(openImport);
  await act(async () => button("마커에서 구간 가져오기").click());
  expect(onSave).not.toHaveBeenCalled();
  expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(1);
  await submit();
  expect(onSave).toHaveBeenCalledExactlyOnceWith(video.id, expect.objectContaining({
    title: "New mix",
    markers: [{ id: expect.any(String), time: 1, title: "First" }, { id: expect.any(String), time: 5, title: "Second" }],
    youtubeSegments: [{ start: 1, end: 5, title: "First" }, { start: 5, end: 12, title: "Second" }],
  }));
  expect(onCreateSegments).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});

it.each(["linked", "plain"])("registers an unnumbered OST list with %s timestamps as segments", async format => {
  const songs = [
    { time: 0, clock: "00:00", title: "[도깨비] 펀치 - Stay With Me" },
    { time: 38, clock: "00:38", title: "샘킴 - Who Are You" },
    { time: 126, clock: "02:06", title: "에일리 - 첫눈처럼 너에게 가겠다" },
    { time: 241, clock: "04:01", title: "[아이리스] 백지영 - 잊지 말아요" },
    { time: 1906, clock: "31:46", title: "[군주 - 가면의 주인] 볼빨간사춘기 - 처음부터 너와 나" },
    { time: 2467, clock: "41:07", title: "10cm - Perfect" },
    { time: 3601, clock: "01:00:01", title: "[라이프] 정승환 - 잘 지내요" },
    { time: 4100, clock: "01:08:20", title: "[이태원 클라쓰] 하현우 - 돌덩이" },
  ];
  const source = { ...video, url: "https://www.youtube.com/watch?v=SHn_z7qLaTQ", duration: 4200 };
  const entries = songs.map(({ time, clock, title }) => {
    const query = time === 0 ? "\\&pp=extra" : String.raw`\&t=${time}s\&pp=extra`;
    const timestamp = format === "linked"
      ? String.raw`[${clock}](${source.url}\&list=RDSHn_z7qLaTQ\&index=1${query})`
      : clock;
    return `${title} ${timestamp}`;
  });
  const text = ["드라마 OST 모음", entries.slice(0, 4).join(" "), "두 번째 목록", entries.slice(4).join("  "), "전체 영상은 위 링크에서 확인하세요."].join("\n");

  await act(async () => render(source));
  await act(async () => button("텍스트에서 마커 가져오기").click());
  await act(async () => {
    const input = container.querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("마커 추출").click());
  expect(notify).toHaveBeenLastCalledWith("마커 8개를 편집 목록에 추가했어요.");
  await act(async () => button("마커에서 구간 가져오기").click());
  await submit();
  expect(onSave).toHaveBeenCalledExactlyOnceWith(source.id, expect.objectContaining({
    youtubeSegments: songs.map(({ time, title }, index) => ({ title, start: time, end: songs[index + 1]?.time ?? source.duration })),
  }));
});

// Rendering the full 500-row editor can exceed Vitest's 5s default on shared CI runners.
it("converts and saves 500 markers as segment rows while loading marker choices on demand", { timeout: 15_000 }, async () => {
  const markers = Array.from({ length: 500 }, (_, time) => ({ id: `marker-${time}`, time, title: `곡 ${time + 1}` }));
  await act(async () => render({ ...video, duration: 500, markers }));
  const details = container.querySelector<HTMLDetailsElement>(".youtube-segments")!;
  details.open = true;
  await act(async () => button("마커에서 구간 가져오기").click());
  expect(details.querySelectorAll(".youtube-segment-row")).toHaveLength(500);
  expect(button("구간 추가").disabled).toBe(true);

  const markerSelect = details.querySelector<HTMLSelectElement>('[aria-label="500번 구간 시작 마커"]')!;
  expect(details.querySelectorAll("option")).toHaveLength(1000);
  await act(async () => markerSelect.focus());
  expect(markerSelect.options).toHaveLength(501);
  await act(async () => markerSelect.blur());
  expect(markerSelect.options).toHaveLength(1);

  await submit();
  expect(onSave).toHaveBeenCalledExactlyOnceWith(video.id, expect.objectContaining({
    youtubeSegments: markers.map(({ title, time }) => ({ title, start: time, end: time + 1 })),
  }));
});

it("dismisses only the marker import dialog when Escape is pressed", async () => {
  await act(async () => render());
  await act(async () => button("텍스트에서 마커 가져오기").click());
  expect(document.activeElement).toBe(container.querySelector("textarea"));
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(container.querySelector("textarea")).toBeNull();
  expect(close).not.toHaveBeenCalled();
  expect(onSave).not.toHaveBeenCalled();
});

it("keeps marker edits during metadata reset and retains the whole draft if saving fails", async () => {
  await act(async () => render());
  await act(async () => button("마커 추가").click());
  await editMarker("1번 마커 시간", "5");
  await act(async () => resetButton().click());
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 마커 시간"]')!.value).toBe("5");
  onSave.mockResolvedValueOnce(false);
  await submit();
  expect(close).not.toHaveBeenCalled();
  expect(container.querySelector<HTMLInputElement>('[name="title"]')!.value).toBe("Original");
  await submit();
  expect(onSave).toHaveBeenLastCalledWith(track.id, expect.objectContaining({
    title: "Original", markers: [expect.objectContaining({ time: 5 })],
  }));
  expect(close).toHaveBeenCalledOnce();
});

it("validates invalid marker drafts before writing anything", async () => {
  await act(async () => render());
  await act(async () => button("마커 추가").click());
  await submit();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("1번 마커 시간");
  expect(onSave).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
});

it("stages both bulk resets until the single save", async () => {
  await act(async () => render({
    ...video, markers: [{ id: "old", time: 3 }], youtubeSegments: [{ title: "Old", start: 2, end: 4 }],
  }));
  await act(async () => button("마커 초기화").click());
  await act(async () => button("구간 정보 초기화").click());
  expect(container.querySelector('[aria-label="1번 마커 시간"]')).toBeNull();
  expect(container.querySelector('[aria-label="1번 구간 시작"]')).toBeNull();
  expect(onSave).not.toHaveBeenCalled();
  await submit();
  expect(onSave).toHaveBeenCalledExactlyOnceWith(video.id, expect.objectContaining({ markers: [], youtubeSegments: [] }));
});
