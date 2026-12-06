// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import DeleteTracksDialog from "./DeleteTracksDialog";
import { createYouTubeTrack } from "./youtube";
let root: Root;
let container: HTMLDivElement;
const close = vi.fn();
const confirm = vi.fn();
const tracks = [createYouTubeTrack("M7lc1UVf-VE", "One"), createYouTubeTrack("aqz-KE-bpKQ", "Two")];
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); container = document.createElement("div"); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); vi.clearAllMocks(); vi.unstubAllGlobals(); });
async function render(deleting = false) { await act(async () => root.render(<DeleteTracksDialog tracks={tracks} deleting={deleting} error="" onConfirm={confirm} close={close} />)); }
it("lists the concrete targets and requires an explicit confirmation", async () => {
  await render();
  expect(container.querySelectorAll("li")).toHaveLength(2);
  expect(container.textContent).toContain("One");
  expect(container.textContent).toContain("Two");
  expect(confirm).not.toHaveBeenCalled();
  await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "취소")!.click());
  expect(close).toHaveBeenCalledOnce();
  expect(confirm).not.toHaveBeenCalled();
  await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "2곡 삭제")!.click());
  expect(confirm).toHaveBeenCalledOnce();
});
it("blocks repeated confirmation and dismissal while deletion is running", async () => {
  await render(true);
  const buttons = [...container.querySelectorAll("button")];
  expect(buttons.find(button => button.textContent === "삭제 중…")!.disabled).toBe(true);
  expect(buttons.find(button => button.textContent === "취소")!.disabled).toBe(true);
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true})));
  expect(close).not.toHaveBeenCalled();
});
