// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ChannelShareDialog from "./ChannelShareDialog";
import { createChannelShareUrl, readChannelShareHash } from "./channel-share";
import { loadYouTubeChannels, saveYouTubeChannels } from "./youtube-channels";

const first = { url: "https://www.youtube.com/@music", name: "Music", channelId: "UCabcdefghijklmnopqrstuv", videos: [{ id: "M7lc1UVf-VE", title: "Keep this video", artist: "Music", publishedAt: "2026-12-12" }] };
const second = { url: "https://www.youtube.com/@other", name: "Other", channelId: "UCabcdefghijklmnopqrstuw" };
let root: Root;
let container: HTMLDivElement;
const close = vi.fn();
const onImported = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  vi.stubGlobal("fetch", vi.fn());
  localStorage.clear();
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); vi.clearAllMocks(); vi.unstubAllGlobals(); });
const button = (text: string) => [...container.querySelectorAll("button")].find(button => button.textContent === text)!;

it("shares only chosen channels, with a manual-copy fallback, and invalidates an old link when selection changes", async () => {
  vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error("Denied"));
  await act(async () => root.render(<ChannelShareDialog mode="send" channels={[first, second]} close={close} />));
  expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="Other 선택"]')!.click());
  await act(async () => button("1개 채널 링크로 공유").click());
  const url = container.querySelector<HTMLInputElement>('[aria-label="채널 공유 링크"]')!.value;
  expect(readChannelShareHash(new URL(url).hash).map(channel => channel.name)).toEqual(["Music"]);
  expect(container.querySelector('[role="status"]')?.textContent).toContain("직접 복사");
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="채널 공유 링크 다시 복사"]')!.click());
  expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2);
  await act(async () => container.querySelector<HTMLInputElement>('[aria-label="Other 선택"]')!.click());
  expect(container.querySelector('[aria-label="채널 공유 링크"]')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("previews shared channels without writing, skips existing aliases, and imports without API calls", async () => {
  saveYouTubeChannels([first]);
  localStorage.setItem("mytunes-youtube-api-key", "receiver-key");
  const hash = new URL(createChannelShareUrl([first, second], "https://example.com/mytunes/")).hash;
  await act(async () => root.render(<ChannelShareDialog mode="receive" hash={hash} close={close} onImported={onImported} />));
  expect(loadYouTubeChannels()).toHaveLength(1);
  expect(container.querySelector<HTMLInputElement>('[aria-label="Music 선택"]')!.disabled).toBe(true);
  expect(container.textContent).toContain("이미 등록됨 1개");
  await act(async () => button("1개 채널 등록").click());
  expect(onImported).toHaveBeenCalledWith(1);
  const saved = loadYouTubeChannels();
  expect(saved).toHaveLength(2);
  expect(saved[0].videos![0].title).toBe("Keep this video");
  expect(saved[1].name).toBe("Other");
  expect(saved[1].videos).toEqual([]);
  expect(localStorage.getItem("mytunes-youtube-api-key")).toBe("receiver-key");
  expect(fetch).not.toHaveBeenCalled();
});

it("retains the selection on storage failure and rejects damaged links", async () => {
  const hash = new URL(createChannelShareUrl([first], "https://example.com/")).hash;
  await act(async () => root.render(<ChannelShareDialog mode="receive" hash={hash} close={close} onImported={onImported} />));
  const originalStorage = localStorage;
  vi.stubGlobal("localStorage", { getItem: (key: string) => originalStorage.getItem(key), setItem: () => { throw new Error("Quota"); } });
  await act(async () => button("1개 채널 등록").click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("등록하지 못했어요");
  expect(container.querySelector<HTMLInputElement>('[aria-label="Music 선택"]')!.checked).toBe(true);
  expect(onImported).not.toHaveBeenCalled();
  await act(async () => root.render(<ChannelShareDialog key="invalid" mode="receive" hash="#channels=broken" close={close} onImported={onImported} />));
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("공유 링크를 읽지 못했어요");
  expect(button("0개 채널 등록").disabled).toBe(true);
});
