// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ExportLinksDialog from "./ExportLinksDialog";
import { createYouTubeTrack } from "./youtube";
const first = { ...createYouTubeTrack("M7lc1UVf-VE", "First"), id: "first" };
const second = { ...createYouTubeTrack("aqz-KE-bpKQ", "Second"), id: "second" };
const local = { ...first, id: "local", source: "local" as const };
let root: Root;
let container: HTMLDivElement;
let exported: Blob | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: vi.fn((blob: Blob) => { exported = blob; return "blob:export"; }), revokeObjectURL: vi.fn() }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.runOnlyPendingTimers(); vi.useRealTimers();
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});
it("lets the user select a playlist and individual links before export", async () => {
  await act(async () => root.render(<ExportLinksDialog tracks={[first, second, local]} playlists={[{id: "list", name: "My list", trackIds: ["first", "second", "local"]}]} results={[first]} selectedIds={[]} close={() => {}} />));
  const scope = container.querySelector("select")!;
  await act(async () => { scope.value = "playlist:list"; scope.dispatchEvent(new Event("change", {bubbles: true})); });
  const boxes = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  expect(boxes).toHaveLength(3);
  await act(async () => boxes[1].click());
  const download = [...container.querySelectorAll("button")].find(button => button.textContent?.includes("JSON 내보내기"))!;
  expect(download.textContent).toContain("1곡");
  await act(async () => download.click());
  expect(JSON.parse(await exported!.text()).tracks.map((track: {title: string}) => track.title)).toEqual(["Second"]);
});
