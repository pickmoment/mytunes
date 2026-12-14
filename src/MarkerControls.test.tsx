// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MarkerControls from "./MarkerControls";
import { createYouTubeTrack } from "./youtube";
const original = { ...createYouTubeTrack("M7lc1UVf-VE", "Track"), duration: 60, markers: [{ id: "a", time: 5 }, { id: "b", title: "Chorus", time: 15 }] };
const onDelete = vi.fn(async (_id: string, _markerId: string) => true);
const onRename = vi.fn(async (_id: string, _markerId: string, _title: string) => true);
const onAdd = vi.fn(async () => true);
const onSeek = vi.fn();
let root: Root;
let container: HTMLDivElement;
function Harness() {
  const [track, setTrack] = useState(original);
  return <MarkerControls track={track} position={0} getPosition={() => 0} onSeek={onSeek} onMove={() => {}} onAdd={onAdd}
    onDelete={async (id, markerId) => {
      const saved = await onDelete(id, markerId);
      if (saved) setTrack(previous => ({ ...previous, markers: previous.markers.filter(marker => marker.id !== markerId) }));
      return saved;
    }} onRename={async (id, markerId, title) => {
      const saved = await onRename(id, markerId, title);
      if (saved) setTrack(previous => ({ ...previous, markers: previous.markers.map(marker => marker.id === markerId ? { ...marker, title: title.trim() || undefined } : marker) }));
      return saved;
    }} />;
}
const button = (label: string) => container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
async function fillInput(selector: string, value: string) {
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>(selector)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const fillName = (value: string) => fillInput(".marker-rename-input", value);
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<Harness />));
  await act(async () => button("마커, 2개").click());
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("filters marker names and seeks to the original time from a search result", async () => {
  const search = '[aria-label="마커 이름 검색"]';
  await fillInput(search, " CHOR ");
  expect(container.querySelectorAll(".marker-list li")).toHaveLength(1);
  await act(async () => container.querySelector<HTMLButtonElement>(".marker-seek")!.click());
  expect(onSeek).toHaveBeenCalledExactlyOnceWith(15);
  expect(button("마커, 2개")).not.toBeNull();

  await fillInput(search, "missing");
  expect(container.querySelector('[role="status"]')?.textContent).toBe("일치하는 마커가 없어요.");
  await act(async () => button("마커 닫기").click());
  await act(async () => button("마커, 2개").click());
  expect(container.querySelectorAll(".marker-list li")).toHaveLength(2);
});

it("deletes only the selected marker, keeps the popup open and never seeks on delete", async () => {
  await act(async () => button("0:05 마커 삭제").click());
  expect(onDelete).toHaveBeenCalledExactlyOnceWith(original.id, "a");
  expect(onSeek).not.toHaveBeenCalled();
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  expect(container.querySelectorAll(".marker-list li")).toHaveLength(1);
  expect(container.textContent).toContain("Chorus");
  expect(container.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true);
  await act(async () => button("0:15 Chorus 마커 삭제").click());
  expect(container.querySelector(".marker-list")).toBeNull();
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  expect(button("마커, 0개")).not.toBeNull();
});
it("blocks repeated mutations while saving and allows retry after deletion fails", async () => {
  let finish!: (saved: boolean) => void;
  onDelete.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await act(async () => button("0:05 마커 삭제").click());
  expect(button("0:15 Chorus 마커 삭제").disabled).toBe(true);
  expect(button("0:15 Chorus 마커 이름 수정").disabled).toBe(true);
  await act(async () => {
    button("0:05 마커 삭제").click();
    button("현재 위치에 마커 추가").click();
    finish(false);
  });
  expect(onDelete).toHaveBeenCalledOnce();
  expect(onAdd).not.toHaveBeenCalled();
  expect(container.querySelectorAll(".marker-list li")).toHaveLength(2);
  expect(container.textContent).toContain("삭제하지 못했어요");
  await act(async () => button("0:05 마커 삭제").click());
  expect(container.querySelectorAll(".marker-list li")).toHaveLength(1);
});
it("edits names inline, permits clearing them and cancels without closing the popup", async () => {
  await act(async () => button("0:05 마커 이름 수정").click());
  expect(document.activeElement).toBe(container.querySelector(".marker-rename-input"));
  await fillName("Intro");
  await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(onRename).toHaveBeenCalledWith(original.id, "a", "Intro");
  expect(container.textContent).toContain("Intro");
  expect(onSeek).not.toHaveBeenCalled();
  await act(async () => button("0:05 Intro 마커 이름 수정").click());
  await fillName("");
  await act(async () => button("마커 이름 저장").click());
  expect(container.textContent).toContain("이름 없는 마커");
  await act(async () => button("0:05 마커 이름 수정").click());
  await fillName("Discard");
  await act(async () => container.querySelector(".marker-rename-input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(onRename).toHaveBeenCalledTimes(2);
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  expect(container.querySelector(".marker-rename-input")).toBeNull();
});
it("retains an edited name after a failed save and permits retry", async () => {
  onRename.mockResolvedValueOnce(false);
  await act(async () => button("0:15 Chorus 마커 이름 수정").click());
  await fillName("Edited chorus");
  await act(async () => button("마커 이름 저장").click());
  expect(container.querySelector<HTMLInputElement>(".marker-rename-input")!.value).toBe("Edited chorus");
  expect(container.textContent).toContain("이름을 저장하지 못했어요");
  await act(async () => button("마커 이름 저장").click());
  expect(container.querySelector(".marker-rename-input")).toBeNull();
  expect(container.textContent).toContain("Edited chorus");
});
