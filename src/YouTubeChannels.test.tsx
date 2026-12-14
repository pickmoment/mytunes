// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import YouTubeChannels from "./YouTubeChannels";
import { loadYouTubeChannels, readChannelUploads, saveYouTubeChannels } from "./youtube-channels";
import type { YouTubeChannel } from "./youtube-channels";
import { loadSavedChannelVideos, SAVED_CHANNEL_VIDEOS_KEY, saveChannelVideos } from "./saved-channel-videos";
vi.mock("./youtube-channels", async importOriginal => ({ ...await importOriginal<typeof import("./youtube-channels")>(), readChannelUploads: vi.fn() }));

const first: YouTubeChannel = { url: "https://www.youtube.com/@music", name: "Music", channelId: "UCabcdefghijklmnopqrstuv", videos: [{ id: "M7lc1UVf-VE", title: "First song", artist: "Music", publishedAt: "2026-12-11" }] };
const second: YouTubeChannel = { url: "https://www.youtube.com/@other", name: "Other", channelId: "UCabcdefghijklmnopqrstuw", videos: [{ id: "aqz-KE-bpKQ", title: "Second song", artist: "Other", publishedAt: "2026-12-12" }] };
let root: Root;
let container: HTMLDivElement;
const startTrack = vi.fn(async () => {});
const onTracksChange = vi.fn();
const onResultsChange = vi.fn();
const setLayout = vi.fn();
const playResults = vi.fn();
const onMenu = vi.fn();
const notify = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear(); sessionStorage.clear();
  localStorage.setItem("mytunes-youtube-api-key", "test-key");
  saveYouTubeChannels([first, second]);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
async function render(layout: "list" | "grid" = "list") { await act(async () => root.render(<YouTubeChannels onMenu={onMenu} onTracksChange={onTracksChange} onResultsChange={onResultsChange} tracksById={new Map()} layout={layout} setLayout={setLayout} playing={false} startTrack={startTrack} playResults={playResults} notify={notify} />)); }
function button(text: string) { return [...container.querySelectorAll("button")].find(button => button.textContent === text)!; }
async function selectChannels(names: string[]) {
  const all = container.querySelector<HTMLButtonElement>('[aria-label="전체 채널 선택"]')!;
  if (all.getAttribute("aria-pressed") !== "true") await act(async () => all.click());
  await act(async () => all.click());
  for (const name of names) await act(async () => button(name).click());
}

const clickLabel = async (label: string) => { await act(async () => container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click()); };
async function chooseVideoView(value: "recent" | "saved") {
  await act(async () => container.querySelector<HTMLButtonElement>(`#channel-${value}-tab`)!.click());
}
const showSaved = () => chooseVideoView("saved");
async function enterChannel(value: string) {
  const input = container.querySelector<HTMLInputElement>('.channel-add input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submitChannel() { await act(async () => container.querySelector(".channel-add")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))); }

it.each(["list", "grid"] as const)("copies the original video link in the %s layout", async layout => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Denied"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  saveChannelVideos(first.videos!);
  await render(layout);

  const label = "First song 영상 링크 복사";
  const original = container.querySelector<HTMLAnchorElement>('[aria-label="First song YouTube에서 열기"]')!;
  expect(original.previousElementSibling?.getAttribute("aria-label")).toBe(label);
  await clickLabel(label);
  expect(writeText).toHaveBeenCalledExactlyOnceWith(original.getAttribute("href"));
  expect(notify).toHaveBeenLastCalledWith("영상 링크를 복사했어요.");

  await showSaved();
  await clickLabel(label);
  expect(writeText).toHaveBeenCalledTimes(2);
  expect(notify).toHaveBeenLastCalledWith("영상 링크를 복사하지 못했어요.");
  expect(startTrack).not.toHaveBeenCalled();
});

it("switches inline tabs while retaining channel controls, search and layout, and shows counts for both lists", async () => {
  saveChannelVideos(first.videos!);
  await render();
  expect(container.querySelectorAll('.channel-results [role="tab"]')).toHaveLength(2);
  expect(container.textContent).not.toContain("채널당 최근 공개 영상 최대 20개 · 새로고침으로 갱신");
  const channelList = container.querySelector(".channel-filters");
  const search = container.querySelector('[aria-label="채널 영상 검색"]');
  const viewToggle = container.querySelector(".view-toggle");
  expect(container.querySelector("#channel-recent-tab span")?.textContent).toBe("2");
  expect(container.querySelector("#channel-saved-tab span")?.textContent).toBe("1");
  await showSaved();
  expect(container.querySelector("#channel-saved-tab")?.getAttribute("aria-selected")).toBe("true");
  expect(container.querySelector(".channel-filters")).toBe(channelList);
  expect(container.querySelector('[aria-label="채널 영상 검색"]')).toBe(search);
  expect(container.querySelector(".view-toggle")).toBe(viewToggle);
  expect(container.textContent).not.toContain("새로고침·채널 등록 해제 후에도 보관");
  expect(container.querySelector(".track-name strong")?.textContent).toBe("First song");
  expect(onResultsChange.mock.lastCall![0]).toHaveLength(1);
  await chooseVideoView("recent");
  expect(container.querySelectorAll(".track-name")).toHaveLength(2);
  expect(onResultsChange.mock.lastCall![0]).toHaveLength(2);
  expect(readChannelUploads).not.toHaveBeenCalled();
});

it("supports keyboard navigation between video tabs and keeps the shared result panel", async () => {
  await render();
  const panel = container.querySelector('[role="tabpanel"]');
  const recent = container.querySelector<HTMLButtonElement>("#channel-recent-tab")!;
  const saved = container.querySelector<HTMLButtonElement>("#channel-saved-tab")!;
  await act(async () => recent.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  expect(saved.getAttribute("aria-selected")).toBe("true");
  expect(saved.tabIndex).toBe(0);
  expect(recent.tabIndex).toBe(-1);
  expect(container.querySelector('[role="tabpanel"]')).toBe(panel);
  expect(panel?.getAttribute("aria-labelledby")).toBe(saved.id);
  await act(async () => saved.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })));
  expect(recent.getAttribute("aria-selected")).toBe("true");
});

it("opens channel registration on demand, disables closing while saving and closes only after success", async () => {
  const third = { url: "https://www.youtube.com/@third", name: "Third", channelId: "UCabcdefghijklmnopqrstux", videos: [] };
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  vi.mocked(readChannelUploads).mockImplementation(async () => { await pending; return { channel: third, videos: [] }; });
  await render();
  expect(container.querySelector(".channel-add input")).toBeNull();
  await act(async () => button("채널 등록").click());
  expect(container.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("관심 채널 등록");
  await enterChannel("@third");
  await submitChannel();
  expect(container.querySelector<HTMLButtonElement>(".dialog-close")!.disabled).toBe(true);
  expect(container.querySelector<HTMLInputElement>(".channel-add input")!.disabled).toBe(true);
  await act(async () => finish());
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(container.querySelector(".channel-add input")).toBeNull();
  expect(loadYouTubeChannels().map(channel => channel.name)).toEqual(["Music", "Other", "Third"]);
});

it("retains the input and registration dialog after failure and supports cancellation", async () => {
  vi.mocked(readChannelUploads).mockRejectedValue(new Error("할당량 초과"));
  await render();
  await act(async () => button("채널 등록").click());
  await enterChannel("@third");
  await submitChannel();
  expect(container.querySelector('[role="dialog"] [role="alert"]')?.textContent).toContain("할당량 초과");
  expect(container.querySelector<HTMLInputElement>(".channel-add input")!.value).toBe("@third");
  expect(loadYouTubeChannels()).toEqual([first, second]);
  await act(async () => button("취소").click());
  expect(container.querySelector('[role="dialog"]')).toBeNull();
});

it("preserves the registration draft while setting a missing API key", async () => {
  localStorage.removeItem("mytunes-youtube-api-key");
  await render();
  await act(async () => button("채널 등록").click());
  await enterChannel("@third");
  await submitChannel();
  expect(container.querySelector(".channel-add-dialog")?.closest(".modal-backdrop")?.getAttribute("aria-hidden")).toBe("true");
  const password = container.querySelector<HTMLInputElement>('input[type="password"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(password, "new-key");
    password.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => container.querySelector<HTMLButtonElement>(".channel-key-dialog .dialog-close")!.click());
  expect(container.querySelector(".channel-add-dialog")?.closest(".modal-backdrop")?.getAttribute("aria-hidden")).toBeNull();
  expect(container.querySelector<HTMLInputElement>(".channel-add input")!.value).toBe("@third");
  expect(readChannelUploads).not.toHaveBeenCalled();
});

it("keeps bookmarked videos after refresh drops them and restores playback after remount and channel removal", async () => {
  vi.mocked(readChannelUploads).mockImplementation(async channel => ({ channel: { ...channel, videos: [] }, videos: [] }));
  await render();
  await clickLabel("First song 영상 저장");
  expect(loadSavedChannelVideos()).toEqual(first.videos);
  expect(startTrack).not.toHaveBeenCalled();
  expect(readChannelUploads).not.toHaveBeenCalled();
  await act(async () => button("새로고침").click());
  expect(container.querySelectorAll(".track-name")).toHaveLength(0);
  await clickLabel("Music 구독 해제");
  await clickLabel("Other 구독 해제");
  await act(async () => root.render(null));
  await render();
  await showSaved();
  expect(container.querySelector(".track-name strong")?.textContent).toBe("First song");
  await clickLabel("First song 재생");
  expect(startTrack).toHaveBeenLastCalledWith("youtube-channel:M7lc1UVf-VE", ["youtube-channel:M7lc1UVf-VE"]);
  expect(onTracksChange.mock.lastCall![0]).toHaveLength(1);
  await clickLabel("First song 저장 해제");
  expect(loadSavedChannelVideos()).toEqual([]);
  expect(container.textContent).toContain("저장한 영상이 없어요");
});

it("bulk saves in the grid, shows all saved channels regardless of feed filters and supports bulk removal", async () => {
  await render("grid");
  await clickLabel("First song 선택");
  await clickLabel("Second song 선택");
  await act(async () => button("선택 영상 저장").click());
  expect(loadSavedChannelVideos()).toHaveLength(2);
  expect(container.querySelectorAll('.channel-save-button[aria-pressed="true"]')).toHaveLength(2);
  await act(async () => button("선택 해제").click());
  await selectChannels([]);
  await showSaved();
  expect(container.querySelectorAll(".track-card")).toHaveLength(2);
  await clickLabel("현재 결과 전체 선택");
  await act(async () => button("선택 영상 저장 해제").click());
  expect(loadSavedChannelVideos()).toEqual([]);
  expect(loadYouTubeChannels()).toEqual([first, second]);
  expect(readChannelUploads).not.toHaveBeenCalled();
});

it("retains bookmarks and button state when saving or removing fails", async () => {
  saveChannelVideos(first.videos!);
  await render();
  const getItem = localStorage.getItem.bind(localStorage);
  vi.stubGlobal("localStorage", { getItem, setItem: () => { throw new Error("Storage full"); } });
  await clickLabel("First song 저장 해제");
  expect(loadSavedChannelVideos()).toEqual(first.videos);
  expect(container.querySelector('[aria-label="First song 저장 해제"]')?.getAttribute("aria-pressed")).toBe("true");
  await clickLabel("Second song 영상 저장");
  expect(loadSavedChannelVideos()).toEqual(first.videos);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("영상을 저장하지 못했어요");
});

it("reports damaged bookmark storage and prevents overwriting it while keeping recent uploads playable", async () => {
  localStorage.setItem(SAVED_CHANNEL_VIDEOS_KEY, "broken");
  await render();
  expect(container.querySelector<HTMLButtonElement>('[aria-label="First song 영상 저장"]')!.disabled).toBe(true);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("저장한 영상을 읽지 못했어요");
  await clickLabel("First song 재생");
  expect(startTrack).toHaveBeenCalled();
  expect(localStorage.getItem(SAVED_CHANNEL_VIDEOS_KEY)).toBe("broken");
});

it("persists channel order across refresh and remount while retaining selections and cached videos", async () => {
  vi.mocked(readChannelUploads).mockImplementation(async channel => ({ channel, videos: channel.videos || [] }));
  await render();
  await selectChannels(["Music"]);
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="First song 선택"]')!.click());
  await act(async () => button("순서 변경").click());
  const move = (label: string) => container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
  expect(move("Music 위로 이동").disabled).toBe(true);
  expect(move("Other 아래로 이동").disabled).toBe(true);
  await act(async () => move("Music 아래로 이동").click());
  expect(loadYouTubeChannels()).toEqual([second, first]);
  expect([...container.querySelectorAll(".channel-order-name")].map(row => row.textContent)).toEqual(["Other", "Music"]);
  await act(async () => button("닫기").click());
  expect(button("Music").getAttribute("aria-pressed")).toBe("true");
  expect(button("Other").getAttribute("aria-pressed")).toBe("false");
  expect(container.querySelector<HTMLInputElement>('[aria-label="First song 선택"]')!.checked).toBe(true);
  expect(readChannelUploads).not.toHaveBeenCalled();
  await act(async () => button("새로고침").click());
  expect(loadYouTubeChannels().map(channel => channel.name)).toEqual(["Other", "Music"]);
  await act(async () => root.render(null));
  await render();
  expect([...container.querySelectorAll('.channel-chip > button[aria-pressed]')].map(row => row.textContent)).toEqual(["Other", "Music"]);
});

it("keeps the current channel order and reports failed persistence in the order dialog", async () => {
  await render();
  await act(async () => button("순서 변경").click());
  const getItem = localStorage.getItem.bind(localStorage);
  vi.stubGlobal("localStorage", { getItem, setItem: () => { throw new Error("Storage full"); } });
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Other 위로 이동"]')!.click());
  expect(container.querySelector('[role="dialog"] [role="alert"]')?.textContent).toContain("채널 순서를 저장하지 못했어요");
  expect([...container.querySelectorAll(".channel-order-name")].map(row => row.textContent)).toEqual(["Music", "Other"]);
  expect(loadYouTubeChannels()).toEqual([first, second]);
});

it("remembers collapsing the channel list without changing selection, results or refresh scope", async () => {
  vi.mocked(readChannelUploads).mockImplementation(async channel => ({ channel, videos: channel.videos || [] }));
  await render();
  await selectChannels(["Other"]);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="채널 목록 접기"]')!.click());
  expect(container.querySelector<HTMLElement>(".channel-filters")!.hidden).toBe(true);
  expect(container.querySelector(".channel-list-toggle")?.textContent).toContain("1/2개 선택");
  expect(container.querySelectorAll(".track-name")).toHaveLength(1);
  await act(async () => button("새로고침").click());
  expect(vi.mocked(readChannelUploads).mock.calls.map(([channel]) => channel.url)).toEqual([second.url]);
  await act(async () => root.render(null));
  await render();
  expect(container.querySelector<HTMLElement>(".channel-filters")!.hidden).toBe(true);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="채널 목록 펼치기"]')!.click());
  expect(container.querySelector<HTMLElement>(".channel-filters")!.hidden).toBe(false);
  await act(async () => root.render(null));
  await render();
  expect(container.querySelector<HTMLElement>(".channel-filters")!.hidden).toBe(false);
});

it("toggles multiple channel buttons without checkboxes and refreshes only the selected channels", async () => {
  const third = { url: "https://www.youtube.com/@third", name: "Third", videos: [{ id: "jNQXAC9IVRw", title: "Third song", artist: "Third", publishedAt: "2026-12-10" }] };
  saveYouTubeChannels([first, second, third]);
  vi.mocked(readChannelUploads).mockImplementation(async channel => ({ channel, videos: channel.videos || [] }));
  await render();
  expect(container.querySelector('.channel-filters input[type="checkbox"]')).toBeNull();
  await selectChannels(["Music", "Other"]);
  expect(button("Music").getAttribute("aria-pressed")).toBe("true");
  expect(button("Other").getAttribute("aria-pressed")).toBe("true");
  expect(button("Third").getAttribute("aria-pressed")).toBe("false");
  expect(container.querySelector('[aria-label="전체 채널 선택"]')?.getAttribute("aria-pressed")).toBe("mixed");
  expect(container.querySelectorAll(".track-name")).toHaveLength(2);
  await act(async () => button("새로고침").click());
  expect(vi.mocked(readChannelUploads).mock.calls.map(([channel]) => channel.url)).toEqual([first.url, second.url]);
  expect(loadYouTubeChannels().some(channel => channel.name === "Third")).toBe(true);
  await selectChannels([]);
  expect(container.querySelector<HTMLButtonElement>('[aria-label="새로고침"]')!.disabled).toBe(true);
  expect(container.querySelector<HTMLButtonElement>('[aria-label="관심 채널 공유"]')!.disabled).toBe(true);
  expect(container.textContent).toContain("채널을 선택해 주세요");
});

it("opens sharing with only the selected channels", async () => {
  await import("./ChannelShareDialog");
  await render();
  await selectChannels(["Other"]);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="관심 채널 공유"]')!.click());
  expect(container.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("관심 채널 공유");
  expect(container.querySelectorAll('[aria-label="공유 채널 목록"] .shared-track')).toHaveLength(1);
  expect(container.querySelector('[aria-label="공유 채널 목록"]')?.textContent).toContain("Other");
  expect(container.querySelector('[aria-label="공유 채널 목록"]')?.textContent).not.toContain("Music");
});

it("sorts dates, titles and channel names in both directions without changing selection playback order", async () => {
  await render();
  const titles = () => [...container.querySelectorAll(".track-name strong")].map(element => element.textContent);
  const click = async (selector: string) => { await act(async () => container.querySelector<HTMLButtonElement>(selector)!.click()); };
  const choose = async (label: string) => {
    await click(".sort-trigger");
    await act(async () => [...container.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent === label)!.click());
  };
  expect(titles()).toEqual(["Second song", "First song"]);
  await click('[aria-label="정렬 방향 전환: 오래된 공개순"]');
  expect(titles()).toEqual(["First song", "Second song"]);
  await click('[aria-label="Second song 선택"]');
  await click('[aria-label="First song 선택"]');
  await choose("제목 가나다순");
  expect(titles()).toEqual(["First song", "Second song"]);
  await click('[aria-label="정렬 방향 전환: 제목 역순"]');
  expect(titles()).toEqual(["Second song", "First song"]);
  await choose("채널명 가나다순");
  expect(titles()).toEqual(["First song", "Second song"]);
  await click('[aria-label="정렬 방향 전환: 채널명 역순"]');
  expect(titles()).toEqual(["Second song", "First song"]);
  expect(onResultsChange.mock.lastCall![0].map((track: { title: string }) => track.title)).toEqual(["Second song", "First song"]);
  await act(async () => button("선택 영상 재생").click());
  expect(startTrack).toHaveBeenLastCalledWith("youtube-channel:aqz-KE-bpKQ", ["youtube-channel:aqz-KE-bpKQ", "youtube-channel:M7lc1UVf-VE"]);
  expect(readChannelUploads).not.toHaveBeenCalled();
});

it("keeps unknown publication dates last in both date sort directions", async () => {
  saveYouTubeChannels([{ ...first, videos: [...first.videos!, { id: "jNQXAC9IVRw", title: "Unknown date", artist: "Music", publishedAt: "" }] }, second]);
  await render();
  const titles = () => [...container.querySelectorAll(".track-name strong")].map(element => element.textContent);
  expect(titles()).toEqual(["Second song", "First song", "Unknown date"]);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="정렬 방향 전환: 오래된 공개순"]')!.click());
  expect(titles()).toEqual(["First song", "Second song", "Unknown date"]);
});

it("uses the shared collection and queues only the filtered channel videos for the shared player", async () => {
  await render();
  expect(container.querySelector(".track-name strong")?.textContent).toBe("Second song");
  expect(container.querySelector('[aria-label="YouTube API 설정"]')).not.toBeNull();
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(3);
  expect(container.querySelector('[aria-label="First song 좋아요"]')).toBeNull();
  await selectChannels(["Music"]);
  expect(container.querySelectorAll(".track-name")).toHaveLength(1);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="First song 재생"]')!.click());
  expect(startTrack).toHaveBeenCalledWith("youtube-channel:M7lc1UVf-VE", ["youtube-channel:M7lc1UVf-VE"]);
  expect(container.querySelector("iframe")).toBeNull();
  expect(onTracksChange.mock.lastCall![0]).toHaveLength(2);
  expect(onResultsChange.mock.lastCall![0].map((track: {id: string}) => track.id)).toEqual(["youtube-channel:M7lc1UVf-VE"]);
  await act(async () => button("전체 재생").click());
  expect(playResults).toHaveBeenCalledWith();
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="검색 결과 셔플 재생"]')!.click());
  expect(playResults).toHaveBeenLastCalledWith(true);
  expect(loadYouTubeChannels()).toHaveLength(2);
});

it("keeps API settings open while entering a key, restores it on remount, and clears the saved key", async () => {
  localStorage.removeItem("mytunes-youtube-api-key");
  await render();
  expect(container.querySelector('input[type="password"]')).toBeNull();
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="YouTube API 설정"]')!.click());
  const input = container.querySelector<HTMLInputElement>('input[type="password"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "sample-key");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  expect(localStorage.getItem("mytunes-youtube-api-key")).toBe("sample-key");
  expect(sessionStorage.getItem("mytunes-youtube-api-key")).toBeNull();
  await act(async () => root.render(null));
  await render();
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="YouTube API 설정"]')!.click());
  expect(container.querySelector<HTMLInputElement>('input[type="password"]')!.value).toBe("sample-key");
  await act(async () => button("저장한 키 지우기").click());
  expect(container.querySelector<HTMLInputElement>('input[type="password"]')!.value).toBe("");
  expect(localStorage.getItem("mytunes-youtube-api-key")).toBeNull();
});

it("uses the shared grid without library editing controls and requests a layout change", async () => {
  await render("grid");
  expect(container.querySelectorAll(".track-card")).toHaveLength(2);
  expect(container.querySelector(".card-heart")).toBeNull();
  expect(container.querySelectorAll(".card-selection")).toHaveLength(2);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Second song 재생"]')!.click());
  expect(startTrack).toHaveBeenCalledWith("youtube-channel:aqz-KE-bpKQ", ["youtube-channel:aqz-KE-bpKQ", "youtube-channel:M7lc1UVf-VE"]);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="목록으로 보기"]')!.click());
  expect(setLayout).toHaveBeenCalledWith("list");
});

it("selects without playing, preserves selection across layouts, and toggles all visible videos", async () => {
  await render();
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="First song 선택"]')!.click());
  expect(startTrack).not.toHaveBeenCalled();
  expect(container.querySelector<HTMLInputElement>('[aria-label="현재 결과 전체 선택"]')!.indeterminate).toBe(true);
  expect(container.textContent).toContain("1개 선택");
  await render("grid");
  expect(container.querySelector<HTMLInputElement>('[aria-label="First song 선택"]')!.checked).toBe(true);
  expect(container.querySelector<HTMLInputElement>('[aria-label="현재 결과 전체 선택"]')!.indeterminate).toBe(true);
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="현재 결과 전체 선택"]')!.click());
  expect(container.textContent).toContain("2개 선택");
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="현재 결과 전체 선택"]')!.click());
  expect(container.querySelector('[aria-label="First song 선택"]:checked')).toBeNull();
  expect(startTrack).not.toHaveBeenCalled();
});

it("plays in selection order, appends whole-result selections, and moves reselected videos to the end", async () => {
  await render();
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="First song 선택"]')!.click());
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="현재 결과 전체 선택"]')!.click());
  await act(async () => button("선택 영상 재생").click());
  expect(startTrack).toHaveBeenLastCalledWith("youtube-channel:M7lc1UVf-VE", ["youtube-channel:M7lc1UVf-VE", "youtube-channel:aqz-KE-bpKQ"]);
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="First song 선택"]')!.click());
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="First song 선택"]')!.click());
  await act(async () => button("선택 영상 재생").click());
  expect(startTrack).toHaveBeenLastCalledWith("youtube-channel:aqz-KE-bpKQ", ["youtube-channel:aqz-KE-bpKQ", "youtube-channel:M7lc1UVf-VE"]);
});

it("keeps selections across filters, plays only selected videos, and prunes unsubscribed videos", async () => {
  await render();
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="First song 선택"]')!.click());
  await selectChannels(["Other"]);
  expect(container.textContent).toContain("다른 검색 결과의 선택 포함");
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="현재 결과 전체 선택"]')!.click());
  await act(async () => button("선택 영상 재생").click());
  expect(startTrack).toHaveBeenCalledWith("youtube-channel:M7lc1UVf-VE", ["youtube-channel:M7lc1UVf-VE", "youtube-channel:aqz-KE-bpKQ"]);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Music 구독 해제"]')!.click());
  expect(container.textContent).toContain("1개 선택");
  startTrack.mockClear();
  await act(async () => button("선택 영상 재생").click());
  expect(startTrack).toHaveBeenCalledWith("youtube-channel:aqz-KE-bpKQ", ["youtube-channel:aqz-KE-bpKQ"]);
  await act(async () => button("선택 해제").click());
  expect([...container.querySelectorAll("button")].some(button => button.textContent === "선택 영상 재생")).toBe(false);
  expect(container.querySelector('input[type="checkbox"]:checked')).toBeNull();
});

it("retains the failed channel's cached videos while refreshing successful channels", async () => {
  vi.mocked(readChannelUploads).mockImplementation(async channel => {
    if (channel.url === second.url) throw new Error("할당량 초과");
    const videos = [{ ...first.videos![0], title: "Updated song" }];
    return { channel: { ...channel, videos }, videos };
  });
  await render();
  await act(async () => button("새로고침").click());
  expect(container.textContent).toContain("Updated song");
  expect(container.textContent).toContain("Second song");
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("1개 채널");
  expect(loadYouTubeChannels()[0].videos![0].title).toBe("Updated song");
});

it("keeps refresh progress and completion out of the page layout and briefly acknowledges completion in the button", async () => {
  vi.useFakeTimers();
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  vi.mocked(readChannelUploads).mockImplementation(async channel => {
    await pending;
    return { channel, videos: channel.videos || [] };
  });
  await render();
  await act(async () => button("새로고침").click());
  expect(container.querySelector('[role="status"]')?.classList.contains("sr-only")).toBe(true);
  expect(container.querySelector('[role="status"]')?.textContent).toContain("확인하고 있어요");
  expect(container.querySelector(".channel-notice")).toBeNull();
  await act(async () => finish());
  expect(button("확인 완료").disabled).toBe(false);
  expect(container.querySelector('[role="status"]')?.classList.contains("sr-only")).toBe(true);
  expect(container.querySelector(".channel-notice")).toBeNull();
  await act(async () => vi.advanceTimersByTime(2500));
  expect(button("새로고침")).toBeDefined();
  expect(readChannelUploads).toHaveBeenCalledTimes(2);
});

it("does not discard a subscription when saving its removal fails", async () => {
  await render();
  vi.stubGlobal("localStorage", { setItem: () => { throw new Error("Storage full"); } });
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Music 구독 해제"]')!.click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("저장하지 못했어요");
  expect(container.querySelector('[aria-label="Music 구독 해제"]')).not.toBeNull();
});

it("rejects a duplicate channel even when registered under its channel ID", async () => {
  vi.mocked(readChannelUploads).mockResolvedValue({ channel: { ...first, url: `https://www.youtube.com/channel/${first.channelId}` }, videos: first.videos! });
  await render();
  await act(async () => button("채널 등록").click());
  const input = container.querySelector<HTMLInputElement>('.channel-add input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, `https://www.youtube.com/channel/${first.channelId}`);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(loadYouTubeChannels()).toHaveLength(2);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("이미 등록");
});
