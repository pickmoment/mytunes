// @vitest-environment happy-dom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePlayerShortcuts } from "./usePlayerShortcuts";

type Actions = Parameters<typeof usePlayerShortcuts>[1];
let root: Root;
let container: HTMLDivElement;
const actions = { toggle: vi.fn(), seek: vi.fn(), skip: vi.fn(), adjustVolume: vi.fn() };
function Harness({ handlers = actions }: { handlers?: Actions }) {
  const searchRef = useRef<HTMLInputElement>(null);
  usePlayerShortcuts(searchRef, handlers);
  return <input ref={searchRef} aria-label="음악 검색" />;
}
function press(key: string, extra: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...extra });
  document.dispatchEvent(event);
  return event;
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Harness />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
it("keeps typing and modal controls separate from global playback shortcuts", () => {
  press(" ");
  expect(actions.toggle).toHaveBeenCalledOnce();
  expect(press("k", { metaKey: true }).defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(container.querySelector("input"));
  press(" ");
  press("ArrowRight");
  expect(actions.toggle).toHaveBeenCalledOnce();
  expect(actions.seek).not.toHaveBeenCalled();
  (document.activeElement as HTMLElement).blur();
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  container.append(dialog);
  press(" ");
  expect(actions.toggle).toHaveBeenCalledOnce();
});
it("changes volume with up/down, permits repeat and leaves modified keys and controls alone", () => {
  expect(press("ArrowUp").defaultPrevented).toBe(true);
  expect(press("ArrowDown", { repeat: true }).defaultPrevented).toBe(true);
  expect(actions.adjustVolume.mock.calls).toEqual([[0.05], [-0.05]]);
  for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { isComposing: true }]) {
    expect(press("ArrowUp", extra).defaultPrevented).toBe(false);
  }
  container.querySelector("input")!.focus();
  expect(press("ArrowDown").defaultPrevented).toBe(false);
  container.querySelector("input")!.blur();
  const menu = document.createElement("div");
  menu.setAttribute("role", "listbox");
  menu.tabIndex = -1;
  container.append(menu);
  menu.focus();
  expect(press("ArrowDown").defaultPrevented).toBe(false);
  menu.blur();
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  container.append(dialog);
  expect(press("ArrowUp").defaultPrevented).toBe(false);
  expect(actions.adjustVolume).toHaveBeenCalledTimes(2);
});
it("uses the latest handlers, preserves key-repeat rules and cleans up on unmount", async () => {
  const latest = { toggle: vi.fn(), seek: vi.fn(), skip: vi.fn(), adjustVolume: vi.fn() };
  await act(async () => root.render(<Harness handlers={latest} />));
  press(" ");
  press(" ", { repeat: true });
  press("ArrowRight", { repeat: true });
  press("ArrowLeft", { ctrlKey: true });
  press("ArrowLeft", { ctrlKey: true, repeat: true });
  expect(latest.toggle).toHaveBeenCalledOnce();
  expect(latest.seek).toHaveBeenCalledWith(5);
  expect(latest.skip).toHaveBeenCalledExactlyOnceWith(-1);
  expect(actions.toggle).not.toHaveBeenCalled();
  await act(async () => root.render(null));
  press(" ");
  expect(latest.toggle).toHaveBeenCalledOnce();
});

it("adds and navigates markers without key repeat, text-input, composition or modifier collisions", async () => {
  const handlers = { ...actions, addMarker: vi.fn(), moveMarker: vi.fn() };
  await act(async () => root.render(<Harness handlers={handlers} />));
  press("m"); press("m", { repeat: true });
  press("z"); press("x"); press("x", { repeat: true });
  expect(handlers.addMarker).toHaveBeenCalledOnce();
  expect(handlers.moveMarker.mock.calls).toEqual([[-1], [1]]);
  press("m", { ctrlKey: true }); press("m", { isComposing: true });
  container.querySelector("input")!.focus();
  press("m"); press("z"); press("x");
  expect(handlers.addMarker).toHaveBeenCalledOnce();
  expect(handlers.moveMarker).toHaveBeenCalledTimes(2);
});

it("uses physical marker keys in Korean and IME modes while protecting typing and modified keys", async () => {
  const handlers = { ...actions, addMarker: vi.fn(), moveMarker: vi.fn() };
  await act(async () => root.render(<Harness handlers={handlers} />));
  expect(press("ㅡ", { code: "KeyM" }).defaultPrevented).toBe(true);
  press("Process", { code: "KeyM", isComposing: true });
  press("Process", { code: "KeyM", isComposing: true, repeat: true });
  press("Process", { code: "KeyZ", isComposing: true });
  press("Process", { code: "KeyX", isComposing: true });
  expect(handlers.addMarker).toHaveBeenCalledTimes(2);
  expect(handlers.moveMarker.mock.calls).toEqual([[-1], [1]]);
  press("m", { code: "KeyN" });
  press("ㅡ", { code: "KeyM", ctrlKey: true });
  press("ㅡ", { code: "KeyM", altKey: true });
  press("ㅡ", { code: "KeyM", shiftKey: true });
  container.querySelector("input")!.focus();
  expect(press("ㅡ", { code: "KeyM", isComposing: true }).defaultPrevented).toBe(false);
  press("Process", { code: "KeyZ", isComposing: true });
  press("Process", { code: "KeyX", isComposing: true });
  expect(handlers.addMarker).toHaveBeenCalledTimes(2);
  expect(handlers.moveMarker).toHaveBeenCalledTimes(2);
});
