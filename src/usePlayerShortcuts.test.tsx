// @vitest-environment happy-dom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePlayerShortcuts } from "./usePlayerShortcuts";

type Actions = Parameters<typeof usePlayerShortcuts>[1];
let root: Root;
let container: HTMLDivElement;
const actions = { toggle: vi.fn(), seek: vi.fn(), skip: vi.fn() };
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
it("uses the latest handlers, preserves key-repeat rules and cleans up on unmount", async () => {
  const latest = { toggle: vi.fn(), seek: vi.fn(), skip: vi.fn() };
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
