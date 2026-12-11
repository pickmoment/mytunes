// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SharedLinksDialog from "./SharedLinksDialog";
import { readShareHash } from "./share-links";
import { createYouTubeTrack } from "./youtube";
import type { Track } from "./types";
vi.mock("./share-links", () => ({ readShareHash: vi.fn() }));
const first = {...createYouTubeTrack("M7lc1UVf-VE", "First"), artist: "공유한 가수"};
const second = createYouTubeTrack("aqz-KE-bpKQ", "Second");
let root: Root;
let container: HTMLDivElement;
const onImport = vi.fn(async () => true);
const close = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(readShareHash).mockResolvedValue([first, second]);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); vi.resetAllMocks(); vi.unstubAllGlobals(); });
async function render(existing: Track[] = [], ready = true) {
  await act(async () => root.render(<SharedLinksDialog hash="#share=test" existing={existing} ready={ready} importing={false} onImport={onImport} close={close} />));
}
it("shows a selection without automatically adding tracks, and adds only the chosen songs", async () => {
  await render();
  expect(onImport).not.toHaveBeenCalled();
  expect(container.querySelector('[aria-label="공유받은 음악 목록"]')?.textContent).toContain("공유한 가수");
  const checks = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  await act(async () => checks[1].click());
  expect(checks[0].indeterminate).toBe(true);
  const add = [...container.querySelectorAll("button")].find(button => button.textContent === "1곡 추가")!;
  await act(async () => add.click());
  expect(onImport).toHaveBeenCalledWith([second]);
  expect(close).toHaveBeenCalledOnce();
});
it("excludes existing songs and waits for the receiver's library to finish loading", async () => {
  await render([], false);
  expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  expect(onImport).not.toHaveBeenCalled();
  await render([{ ...first, id: "already-saved" }], true);
  const checks = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  expect(checks[1].disabled).toBe(true);
  expect(checks[1].checked).toBe(false);
  expect(checks[2].checked).toBe(true);
  expect(container.textContent).toContain("이미 추가됨 1곡");
});
it("reports invalid links without saving and preserves a valid selection when saving fails", async () => {
  vi.mocked(readShareHash).mockRejectedValueOnce(new Error("Damaged link"));
  await render();
  expect(container.querySelector('[role="alert"]')?.textContent).toBe("Damaged link");
  expect(onImport).not.toHaveBeenCalled();
  await act(async () => root.render(null));
  onImport.mockResolvedValueOnce(false);
  await render();
  await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "2곡 추가")!.click());
  expect(close).not.toHaveBeenCalled();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("추가하지 못했어요");
});

it("shows progress and prevents duplicate submissions or dismissal while extracting source information", async () => {
  let finish!: (success: boolean) => void;
  onImport.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
  await render();
  const add = [...container.querySelectorAll('button')].find(button => button.textContent === '2곡 추가')!;
  await act(async () => add.click());
  expect(container.querySelector('[role="status"]')?.textContent).toContain("곡 정보를 가져오고 있어요");
  expect(add.disabled).toBe(true);
  expect([...container.querySelectorAll('button')].every(button => button.disabled)).toBe(true);
  await act(async () => { add.click(); document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})); });
  expect(onImport).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  await act(async () => {finish(true);});
  expect(close).toHaveBeenCalledOnce();
});
