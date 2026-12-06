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
