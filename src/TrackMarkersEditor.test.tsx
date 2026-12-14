// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TrackMarkersEditor from "./TrackMarkersEditor";
import type { TrackMarker } from "./types";
import { createYouTubeTrack } from "./youtube";
let root: Root;
let container: HTMLDivElement;
const save = vi.fn(async (_id: string, _markers: TrackMarker[]) => true);
const seek = vi.fn();
const track = { ...createYouTubeTrack("M7lc1UVf-VE", "Song"), duration: 60 };
function button(text: string) { return [...container.querySelectorAll("button")].find(button => button.textContent?.includes(text))!; }
async function fill(label: string, value: string) {
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); root = createRoot(container);
  await act(async () => root.render(<TrackMarkersEditor track={track} onSave={save} getPosition={() => 20.125} onSeek={seek} />));
});
afterEach(async () => { await act(async () => root.unmount()); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("stages unnamed markers until explicitly saved, sorts them and allows later removal", async () => {
  await act(async () => button("현재 위치 추가").click());
  await act(async () => button("마커 추가").click());
  await fill("2번 마커 시간", "0:10.5");
  expect(save).not.toHaveBeenCalled();
  await act(async () => button("마커 저장").click());
  expect(save).toHaveBeenCalledWith(track.id, [expect.objectContaining({ time: 10.5 }), expect.objectContaining({ time: 20.125 })]);
  expect(save.mock.calls[0][1].every(marker => marker.title === undefined)).toBe(true);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="1번 마커로 이동"]')!.click());
  expect(seek).toHaveBeenCalledWith(10.5);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="1번 마커 삭제"]')!.click());
  await act(async () => button("마커 저장").click());
  expect(save.mock.calls.at(-1)![1]).toHaveLength(1);
});

it("rejects duplicate times and retains edits after a failed save so it can be retried", async () => {
  await act(async () => button("현재 위치 추가").click());
  await act(async () => button("현재 위치 추가").click());
  await act(async () => button("마커 저장").click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("같은 시점");
  expect(save).not.toHaveBeenCalled();
  await fill("2번 마커 시간", "30");
  await fill("2번 마커 이름", "Chorus");
  save.mockResolvedValueOnce(false);
  await act(async () => button("마커 저장").click());
  expect(container.querySelector<HTMLInputElement>('[aria-label="2번 마커 이름"]')!.value).toBe("Chorus");
  await act(async () => button("마커 저장").click());
  expect(save).toHaveBeenCalledTimes(2);
  expect(container.textContent).toContain("마커를 저장했어요");
});

it("opens saved unnamed markers without reporting false changes from sub-millisecond precision", async () => {
  await act(async () => root.render(<TrackMarkersEditor key="loaded" track={{ ...track, markers: [{ id: "a", time: 0.0009 }, { id: "b", time: 15, title: "Chorus" }] }} onSave={save} />));
  expect(button("마커 저장").disabled).toBe(true);
  expect(container.textContent).not.toContain("수정한 마커는");
});

it("keeps markers beyond an updated duration visible so their times can be repaired", async () => {
  await act(async () => root.render(<TrackMarkersEditor key="shortened" track={{ ...track, duration: 10, markers: [{ id: "a", time: 15 }] }} onSave={save} />));
  expect(container.querySelector<HTMLInputElement>('[aria-label="1번 마커 시간"]')!.value).toBe("0:15");
  await fill("1번 마커 시간", "5");
  await act(async () => button("마커 저장").click());
  expect(save).toHaveBeenCalledWith(track.id, [expect.objectContaining({ id: "a", time: 5 })]);
});

it("adds saved segment starts to the marker draft without replacing or duplicating nearby markers", async () => {
  const song = { ...track, markers: [{ id: "keep", time: 5.02, title: "My marker" }] };
  await act(async () => root.render(<TrackMarkersEditor key="segment-markers" track={song} onSave={save} />));
  await fill("1번 마커 이름", "Edited marker");
  await act(async () => root.render(<TrackMarkersEditor key="segment-markers" track={{ ...song, youtubeSegments: [
    { start: 5, end: 10, title: "Already marked" },
    { start: 20.125, end: 25, title: "Next song" },
  ] }} onSave={save} />));
  await act(async () => button("저장된 구간 시작점 가져오기").click());
  await act(async () => button("저장된 구간 시작점 가져오기").click());
  expect(save).not.toHaveBeenCalled();
  await act(async () => button("마커 저장").click());
  expect(save).toHaveBeenCalledWith(song.id, [
    { id: "keep", time: 5.02, title: "Edited marker" },
    { id: expect.any(String), time: 20.125, title: "Next song" },
  ]);
});
