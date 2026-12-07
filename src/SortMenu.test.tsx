// @vitest-environment happy-dom
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SortMenu from "./SortMenu";
import { defaultSortDirection } from "./library";
import { usePlayerShortcuts } from "./usePlayerShortcuts";
import type { Sort, SortDirection } from "./types";

let root: Root;
let container: HTMLDivElement;
const adjustVolume = vi.fn();
function Harness() {
  const [sort, setSort] = useState<Sort>("added");
  const [direction, setDirection] = useState<SortDirection>("desc");
  const searchRef = useRef<HTMLInputElement>(null);
  usePlayerShortcuts(searchRef, { toggle: vi.fn(), seek: vi.fn(), skip: vi.fn(), adjustVolume });
  return <SortMenu value={sort} direction={direction}
    onChange={(value) => { setSort(value); setDirection(defaultSortDirection(value)); }}
    onDirectionChange={() => setDirection(value => value === "asc" ? "desc" : "asc")} />;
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
it("updates sort labels in both directions and supports keyboard selection without changing volume", async () => {
  const trigger = container.querySelector<HTMLButtonElement>(".sort-trigger")!;
  const direction = container.querySelector<HTMLButtonElement>(".sort-direction")!;
  expect(trigger.textContent).toBe("최근 추가순");
  await act(async () => direction.click());
  expect(trigger.getAttribute("aria-label")).toBe("음악 정렬: 오래된 추가순");
  expect(direction.getAttribute("aria-label")).toBe("정렬 방향 전환: 최근 추가순");
  trigger.focus();
  await act(async () => trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })));
  const list = container.querySelector<HTMLElement>('[role="listbox"]')!;
  expect(document.activeElement).toBe(list);
  expect(list.querySelector('[aria-selected="true"]')?.textContent).toBe("오래된 추가순");
  await act(async () => list.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })));
  await act(async () => list.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
  expect(trigger.textContent).toBe("제목 가나다순");
  expect(document.activeElement).toBe(trigger);
  expect(container.querySelector('[role="listbox"]')).toBeNull();
  expect(adjustVolume).not.toHaveBeenCalled();
  await act(async () => direction.click());
  expect(trigger.textContent).toBe("제목 역순");
});
