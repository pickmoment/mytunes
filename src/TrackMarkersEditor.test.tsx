// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TrackMarkersEditor, { MarkerTextImportDialog, markerRowsFor } from "./TrackMarkersEditor";
import type { Track } from "./types";
import { createYouTubeTrack } from "./youtube";
let root: Root;
let container: HTMLDivElement;
const seek = vi.fn();
const notify = vi.fn();
const track = { ...createYouTubeTrack("M7lc1UVf-VE", "Song"), duration: 60 };
function button(text: string) { return [...container.querySelectorAll("button")].find(button => button.textContent?.includes(text))!; }
async function fill(label: string, value: string) {
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function extract(text: string) {
  if (!container.querySelector("textarea")) await act(async () => button("텍스트에서 마커 가져오기").click());
  const input = container.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("마커 추출").click());
}
function Editor({ song }: { song: Track }) {
  const [rows, setRows] = useState(() => markerRowsFor(song));
  const [open, setOpen] = useState(false);
  return <>
    <TrackMarkersEditor track={song} rows={rows} setRows={setRows} onOpenImport={() => setOpen(true)} getPosition={() => 20.125} onSeek={seek} />
    {open && <MarkerTextImportDialog track={song} rows={rows} setRows={setRows} close={() => setOpen(false)} notify={notify} />}
  </>;
}
function render(song: Track = track) {
  return act(async () => root.render(<Editor song={song} />));
}
function markerNames() {
  return [...container.querySelectorAll<HTMLInputElement>('input[aria-label$="번 마커 이름"]')].map(input => input.value);
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("adds the current position, seeks to it and clears all marker rows", async () => {
  await render();
  await act(async () => button("현재 위치 추가").click());
  await act(async () => button("마커 추가").click());
  await fill("2번 마커 시간", "0:10.5");
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="1번 마커로 이동"]')!.click());
  expect(seek).toHaveBeenCalledWith(20.125);
  await act(async () => button("마커 초기화").click());
  expect(markerNames()).toEqual([]);
  expect(button("마커 초기화").disabled).toBe(true);
});

it("keeps markers beyond an updated duration visible so their times can be repaired", async () => {
  await render({ ...track, duration: 10, markers: [{ id: "a", time: 15 }] });
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 마커 시간"]')!.value).toBe("00:00:15");
  expect(container.querySelector<HTMLButtonElement>('[aria-label="1번 마커로 이동"]')!.disabled).toBe(true);
  await fill("1번 마커 시간", "5");
  expect(container.querySelector<HTMLButtonElement>('[aria-label="1번 마커로 이동"]')!.disabled).toBe(false);
});

it("imports inline YouTube timestamps into the marker draft while preserving nearby existing markers", async () => {
  const song = { ...track, duration: 4000, markers: [{ id: "keep", time: 5.02, title: "My marker" }],
    youtubeSegments: [{ start: 10, end: 12, title: "Saved segment" }] };
  await render(song);
  expect(button("마커 초기화").previousElementSibling).toBe(button("텍스트에서 마커 가져오기"));
  expect(container.querySelector("textarea")).toBeNull();
  await fill("1번 마커 이름", "Edited marker");
  const text = String.raw`팝송[🌴](https://www.youtube.com/s/gaming/emoji/palm.png) [0:01](https://www.youtube.com/watch?v=M7lc1UVf-VE\&t=1s) The Chainsmokers - Closer [0:05](https://www.youtube.com/watch?v=M7lc1UVf-VE\&t=5s) Already marked  케이팝[🌴](https://www.youtube.com/s/gaming/emoji/palm.png) [1:01:26](https://www.youtube.com/watch?v=M7lc1UVf-VE\&t=3686s\&pp=extra) 레드벨벳 - 러시안 룰렛`;
  await extract(text);
  expect(notify).toHaveBeenLastCalledWith("마커 2개를 편집 목록에 추가했어요.");
  expect(container.querySelector("textarea")).toBeNull();
  expect([...container.querySelectorAll<HTMLInputElement>('input[aria-label$="번 마커 시간"]')].map(input => input.value))
    .toEqual(["00:00:01", "00:00:05.02", "01:01:26"]);
  await extract(text);
  expect(notify).toHaveBeenLastCalledWith("텍스트의 모든 시점에 이미 마커가 있어요.");
  expect(container.querySelector("textarea")).toBeNull();
  expect(button("저장된 구간 시작점 가져오기")).toBeUndefined();
  expect(markerNames()).toEqual(["The Chainsmokers - Closer", "Edited marker", "레드벨벳 - 러시안 룰렛"]);
});

it("imports plain timestamp lines with an unknown duration and preserves the draft after malformed input", async () => {
  const song = { ...track, duration: 0 };
  await render(song);
  await extract("트랙 목록\r\n00:00:01 - 첫 곡\r\n• 0:30 Last Song (ft. Guest)");
  await extract("0:10 유효한 시점\n0:75 잘못된 시점");
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("2번째 시간");
  expect(container.querySelector("textarea")?.value).toContain("0:75");
  expect(markerNames()).toEqual(["첫 곡", "Last Song (ft. Guest)"]);
});

it("imports numbered YouTube titles before their timestamps and removes the list numbering", async () => {
  await render({ ...track, duration: 8300 });
  const text = [
    String.raw`1\. 꿈꾸던 어른이 되었나요? - 머무르  [00:01](https://www.youtube.com/watch?v=O_YSxlK5gYM\&t=1s)`,
    String.raw`2. 연애의 조건 - 베스티 [03:28](https://www.youtube.com/watch?v=O_YSxlK5gYM\&t=208s)`,
    String.raw`19. Lowkey - PLAVE & RIIZE [59:28](https://www.youtube.com/watch?v=O_YSxlK5gYM\&t=3568s)`,
    String.raw`22. Looks Can Kill - IVE(아이브) [1:09:05](https://www.youtube.com/watch?v=O_YSxlK5gYM\&t=4145s\&pp=extra)`,
    String.raw`42. 나는 너라서 - 백호 [2:17:54](https://www.youtube.com/watch?v=O_YSxlK5gYM\&t=8274s)`,
  ].join("  ");

  await extract(text);

  expect(markerNames()).toEqual([
    "꿈꾸던 어른이 되었나요? - 머무르",
    "연애의 조건 - 베스티",
    "Lowkey - PLAVE & RIIZE",
    "Looks Can Kill - IVE(아이브)",
    "나는 너라서 - 백호",
  ]);
  expect([...container.querySelectorAll<HTMLInputElement>('input[aria-label$="번 마커 시간"]')].map(input => input.value))
    .toEqual(["00:00:01", "00:03:28", "00:59:28", "01:09:05", "02:17:54"]);
  expect(container.querySelector("textarea")).toBeNull();
});
