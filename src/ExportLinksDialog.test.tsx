// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ExportLinksDialog from "./ExportLinksDialog";
import { createYouTubeTrack } from "./youtube";
import { createShareUrl } from "./share-links";
vi.mock("./share-links", () => ({createShareUrl: vi.fn()}));
const first = { ...createYouTubeTrack("M7lc1UVf-VE", "First"), id: "first" };
const second = { ...createYouTubeTrack("aqz-KE-bpKQ", "Second"), id: "second" };
const local = { ...first, id: "local", source: "local" as const };
let root: Root;
let container: HTMLDivElement;
let exported: Blob | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.mocked(createShareUrl).mockReset().mockResolvedValue("https://example.com/#share=3j.test");
  vi.stubGlobal("navigator", {clipboard: {writeText: vi.fn().mockResolvedValue(undefined)}});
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
  expect(boxes[0].indeterminate).toBe(true);
  const download = [...container.querySelectorAll("button")].find(button => button.textContent?.includes("JSON 내보내기"))!;
  expect(download.textContent).toContain("1곡");
  await act(async () => download.click());
  expect(JSON.parse(await exported!.text()).tracks.map((track: {title: string}) => track.title)).toEqual(["Second"]);
});

it("shows and recopies a generated link, then clears it when the selection changes", async () => {
  await act(async () => root.render(<ExportLinksDialog tracks={[first, second]} playlists={[]} results={[first, second]} selectedIds={[]} close={() => {}} />));
  const share = [...container.querySelectorAll('button')].find(button => button.textContent?.includes('링크로 공유'))!;
  await act(async () => share.click());
  expect(container.querySelector<HTMLInputElement>('input[aria-label="공유 링크"]')?.value).toBe("https://example.com/#share=3j.test");
  expect(navigator.clipboard.writeText).toHaveBeenCalledOnce();
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="공유 링크 다시 복사"]')!.click());
  expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2);
  expect(createShareUrl).toHaveBeenCalledOnce();
  await act(async () => container.querySelector<HTMLInputElement>('input[aria-label="First 내보내기"]')!.click());
  expect(container.querySelector('input[aria-label="공유 링크"]')).toBeNull();
  expect(share.textContent).toContain("1곡");
});

it("keeps the link selectable when clipboard access is denied and disables export for empty lists", async () => {
  vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error("Denied"));
  await act(async () => root.render(<ExportLinksDialog tracks={[first]} playlists={[]} results={[first]} selectedIds={[]} close={() => {}} />));
  await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('링크로 공유'))!.click());
  expect(container.querySelector('[role="status"]')?.textContent).toContain("직접 복사");
  expect(container.querySelector('input[aria-label="공유 링크"]')).not.toBeNull();
  await act(async () => container.querySelector<HTMLInputElement>('input[aria-label="내보낼 음악 전체 선택"]')!.click());
  expect([...container.querySelectorAll('button')].filter(button => /링크로 공유|JSON 내보내기/.test(button.textContent || "")).every(button => button.disabled)).toBe(true);
});
