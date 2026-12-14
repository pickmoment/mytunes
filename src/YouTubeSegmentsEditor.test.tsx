// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import YouTubeSegmentsEditor, { segmentRowsFor } from "./YouTubeSegmentsEditor";
import { createYouTubeTrack } from "./youtube";
import type { Track, TrackMarker } from "./types";

let root: Root;
let container: HTMLDivElement;
const onCreate = vi.fn(async (_track: Track) => true);
const source = { ...createYouTubeTrack("M7lc1UVf-VE", "Mix"), duration: 60 };
function Editor({ track, markerDraft }: { track: Track; markerDraft?: TrackMarker[] }) {
  const [initial] = useState(() => segmentRowsFor(track));
  const [rows, setRows] = useState(initial);
  return <YouTubeSegmentsEditor track={track} rows={rows} setRows={setRows} markerDraft={markerDraft}
    dirty={rows !== initial} onCreate={onCreate} />;
}
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); container = document.createElement("div"); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); vi.clearAllMocks(); vi.unstubAllGlobals(); });
async function render(track: Track = source, markerDraft?: TrackMarker[]) {
  await act(async () => root.render(<Editor track={track} markerDraft={markerDraft} />));
}
function button(text: string) { return [...container.querySelectorAll("button")].find(button => button.textContent?.includes(text))!; }
function value(label: string) { return container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)?.value; }

it("creates songs from saved segments and disables creation when those segments are cleared in the draft", async () => {
  const track = { ...source, youtubeSegments: [{ title: "Saved", start: 1.125, end: 10.5 }] };
  await render(track);
  expect(value("1번 구간 제목")).toBe("Saved");
  expect(value("1번 구간 시작")).toBe("1.125");
  await act(async () => button("구간으로 곡 생성").click());
  expect(onCreate).toHaveBeenCalledWith(track);
  await act(async () => button("구간 정보 초기화").click());
  expect(value("1번 구간 제목")).toBeUndefined();
  expect(button("구간으로 곡 생성").disabled).toBe(true);
});

it("uses named or unnamed markers to fill individual segment boundaries", async () => {
  await render({ ...source, markers: [{ id: "start", time: 5 }, { id: "end", title: "Chorus", time: 15.5 }] });
  for (const [label, id] of [["1번 구간 시작 마커", "start"], ["1번 구간 끝 마커", "end"]]) {
    const select = container.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!;
    await act(async () => select.dispatchEvent(new FocusEvent("focusin", { bubbles: true })));
    await act(async () => {
      select.value = id;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  expect(value("1번 구간 시작")).toBe("5");
  expect(value("1번 구간 끝")).toBe("15.5");
  expect(onCreate).not.toHaveBeenCalled();
});

it("converts marker edits into ordered segment rows with fallback titles and the video end", async () => {
  await render(source, [{ id: "b", time: 30 }, { id: "end", time: 60, title: "End" }, { id: "a", time: 5, title: "Intro" }]);
  expect(button("구간 정보 초기화").previousElementSibling).toBe(button("마커에서 구간 가져오기"));
  await act(async () => button("마커에서 구간 가져오기").click());
  expect(value("1번 구간 제목")).toBe("Intro");
  expect(value("1번 구간 시작")).toBe("5");
  expect(value("1번 구간 끝")).toBe("30");
  expect(value("2번 구간 제목")).toBe("구간 2");
  expect(value("2번 구간 시작")).toBe("30");
  expect(value("2번 구간 끝")).toBe("60");
  expect(value("3번 구간 제목")).toBeUndefined();
  expect(onCreate).not.toHaveBeenCalled();
});

it("leaves the final end editable when the video duration is unknown", async () => {
  await render({ ...source, duration: 0, markers: [{ id: "a", time: 1, title: "첫 곡" }, { id: "b", time: 30, title: "두 번째 곡" }] });
  expect(container.querySelector("textarea")).toBeNull();
  await act(async () => button("마커에서 구간 가져오기").click());
  expect(container.querySelector('[role="status"]')?.textContent).toContain("마지막 구간의 끝 시간");
  expect(value("2번 구간 끝")).toBe("");
});

it("keeps the segment draft when the markers exceed the segment limit even with an unknown end", async () => {
  const markers = Array.from({ length: 501 }, (_, time) => ({ id: `marker-${time}`, time }));
  await render({ ...source, duration: 0, markers });
  await act(async () => button("마커에서 구간 가져오기").click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("최대 500개");
  expect(value("1번 구간 제목")).toBe("");
  expect(value("2번 구간 제목")).toBeUndefined();
});
