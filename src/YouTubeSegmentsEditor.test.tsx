// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import YouTubeSegmentsEditor from "./YouTubeSegmentsEditor";
import { createYouTubeTrack } from "./youtube";
import type { Track } from "./types";
let root: Root;
let container: HTMLDivElement;
const onSavePlan = vi.fn(async () => true);
const onCreate = vi.fn(async () => true);
const source = { ...createYouTubeTrack("M7lc1UVf-VE", "Mix"), duration: 60 };
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); container = document.createElement("div"); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); vi.clearAllMocks(); vi.unstubAllGlobals(); });
async function render(track: Track = source) { await act(async () => root.render(<YouTubeSegmentsEditor track={track} onSavePlan={onSavePlan} onCreate={onCreate} />)); }
function button(text: string) { return [...container.querySelectorAll("button")].find(button => button.textContent?.includes(text))!; }
async function fill(label: string, value: string) {
  await act(async () => { const input = container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", {bubbles: true})); });
}
async function extract(text: string) {
  const input = container.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("구간 추출").click());
}
it("saves definitions without generating tracks, then exposes a separate creation action", async () => {
  await render();
  await fill("1번 구간 제목", "Part one");
  await fill("1번 구간 끝", "0:10");
  expect(button("구간으로 곡 생성").disabled).toBe(true);
  await act(async () => button("구간 정보 저장").click());
  expect(onSavePlan).toHaveBeenCalledWith(source, [{ title: "Part one", start: 0, end: 10 }]);
  expect(onCreate).not.toHaveBeenCalled();
  expect(button("구간으로 곡 생성").disabled).toBe(false);
  await act(async () => button("구간으로 곡 생성").click());
  expect(onCreate).toHaveBeenCalledWith(source);
});
it("loads saved definitions and requires edits to be saved before creating songs", async () => {
  await render({ ...source, youtubeSegments: [{title: "Saved", start: 1.125, end: 10.5}] });
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 구간 제목"]')!.value).toBe("Saved");
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 구간 시작"]')!.value).toBe("1.125");
  expect(button("구간으로 곡 생성").disabled).toBe(false);
  await fill("1번 구간 제목", "Edited");
  expect(button("구간으로 곡 생성").disabled).toBe(true);
  expect(onSavePlan).not.toHaveBeenCalled();
});

it("uses named or unnamed markers to fill segment boundaries without generating songs", async () => {
  await render({ ...source, markers: [{ id: "start", time: 5 }, { id: "end", title: "Chorus", time: 15.5 }] });
  await fill("1번 구간 제목", "Marked section");
  for (const [label, value] of [["1번 구간 시작 마커", "start"], ["1번 구간 끝 마커", "end"]]) {
    await act(async () => {
      const select = container.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!;
      select.value = value; select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 구간 시작"]')!.value).toBe("5");
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 구간 끝"]')!.value).toBe("15.5");
  await act(async () => button("구간 정보 저장").click());
  expect(onSavePlan).toHaveBeenCalledWith(expect.anything(), [{ title: "Marked section", start: 5, end: 15.5 }]);
  expect(onCreate).not.toHaveBeenCalled();
});

it("fills editable rows from inline YouTube timestamps and saves with the known video end", async () => {
  const track = { ...source, duration: 4000 };
  await render(track);
  await extract(String.raw`팝송[🌴](https://www.youtube.com/s/gaming/emoji/palm.png) [0:01](https://www.youtube.com/watch?v=M7lc1UVf-VE\&t=1s) The Chainsmokers - Closer  케이팝[🌴](https://www.youtube.com/s/gaming/emoji/palm.png) [1:01:26](https://www.youtube.com/watch?v=M7lc1UVf-VE\&t=3686s\&pp=extra) 레드벨벳 - 러시안 룰렛`);
  expect(container.querySelector('[role="status"]')?.textContent).toContain("2개 구간");
  expect(onSavePlan).not.toHaveBeenCalled();
  await act(async () => button("구간 정보 저장").click());
  expect(onSavePlan).toHaveBeenCalledWith(track, [
    { title: "The Chainsmokers - Closer", start: 1, end: 3686 },
    { title: "레드벨벳 - 러시안 룰렛", start: 3686, end: 4000 },
  ]);
  expect(onCreate).not.toHaveBeenCalled();
});

it("keeps an unknown final end editable and preserves the draft when a later extraction fails", async () => {
  const track = { ...source, duration: 0 };
  await render(track);
  await extract("트랙 목록\r\n0:01 - 첫 곡\r\n• 0:30 Last Song (ft. Guest)");
  expect(container.querySelector('[role="status"]')?.textContent).toContain("마지막 구간의 끝 시간");
  expect(container.querySelector<HTMLInputElement>('[aria-label="2번 구간 끝"]')?.value).toBe("");
  await extract("0:30 첫 곡\n0:30 두 번째 곡");
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("2번 구간의 시작 시간");
  await fill("2번 구간 끝", "1:00");
  await act(async () => button("구간 정보 저장").click());
  expect(onSavePlan).toHaveBeenCalledWith(track, [
    { title: "첫 곡", start: 1, end: 30 },
    { title: "Last Song (ft. Guest)", start: 30, end: 60 },
  ]);
});

it("uses the latest saved markers as segment starts, with a fallback title and the video end", async () => {
  const track = { ...source, youtubeSegments: [{ title: "Old range", start: 1, end: 3 }] };
  await render(track);
  const updated = { ...track, markers: [
    { id: "b", time: 30 }, { id: "end", time: 60, title: "End" }, { id: "a", time: 5, title: "Intro" },
  ] };
  await render(updated);
  await act(async () => button("저장된 마커로 구간 채우기").click());
  expect(onSavePlan).not.toHaveBeenCalled();
  await act(async () => button("구간 정보 저장").click());
  expect(onSavePlan).toHaveBeenCalledWith(updated, [
    { title: "Intro", start: 5, end: 30 },
    { title: "구간 2", start: 30, end: 60 },
  ]);
  expect(onCreate).not.toHaveBeenCalled();
});
