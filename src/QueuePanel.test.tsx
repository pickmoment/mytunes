// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import QueuePanel from "./QueuePanel";
import { channelVideoTrack } from "./youtube-channels";

const tracks = ["M7lc1UVf-VE", "aqz-KE-bpKQ", "jNQXAC9IVRw"].map((id, index) => channelVideoTrack({ id, title: `Video ${index + 1}`, artist: "Channel", publishedAt: "2026-12-12" }));
const onPlay = vi.fn(async () => {});
const onReorder = vi.fn();
let root: Root;
let container: HTMLDivElement;
function Harness() {
  const [queue, setQueue] = useState(tracks.map(track => track.id));
  return <QueuePanel queue={queue} tracksById={new Map(tracks.map(track => [track.id, track]))} currentId={tracks[0].id} playing onClose={() => {}} onPlay={onPlay} onReorder={(id, targetId, after) => {
    onReorder(id, targetId, after);
    setQueue(previous => { const next = previous.filter(value => value !== id); next.splice(next.indexOf(targetId) + (after ? 1 : 0), 0, id); return next; });
  }} />;
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root.render(<Harness />));
});
afterEach(async () => { await act(async () => root.unmount()); vi.clearAllMocks(); vi.unstubAllGlobals(); });
const order = () => [...container.querySelectorAll(".queue-track strong")].map(element => element.textContent);

it("moves queued videos with the arrow controls without triggering playback", async () => {
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Video 1 위로 이동"]')!.disabled).toBe(true);
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Video 3 아래로 이동"]')!.disabled).toBe(true);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Video 1 아래로 이동"]')!.click());
  expect(order()).toEqual(["Video 2", "Video 1", "Video 3"]);
  expect(onPlay).not.toHaveBeenCalled();
  expect(container.querySelector(".queue-track.active strong")?.textContent).toBe("Video 1");
});

it("moves items with Alt+Arrow keys and preserves normal playback clicks", async () => {
  await act(async () => container.querySelector('[aria-label="Video 3 순서 변경"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true })));
  expect(order()).toEqual(["Video 1", "Video 3", "Video 2"]);
  expect(onPlay).not.toHaveBeenCalled();
  await act(async () => container.querySelector<HTMLButtonElement>(`[data-queue-id="${tracks[2].id}"] .queue-track`)!.click());
  expect(onPlay).toHaveBeenCalledWith(tracks[2].id);
});
