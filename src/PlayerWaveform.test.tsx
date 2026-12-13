// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import PlayerWaveform from "./PlayerWaveform";

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(saved: string) {
  localStorage.setItem("mytunes-visualization-mode", saved);
  await act(async () => root.render(<PlayerWaveform playing={false} position={0} volume={1} muted={false} audio={() => null} />));
  return container.querySelector("button")!;
}

it.each(["neko", "snail", "dancer"])("replaces the removed saved %s style with the sketch trio", async saved => {
  const button = await render(saved);
  expect(button.dataset.visualization).toBe("sketch-snail");
  expect(button.getAttribute("aria-label")).toContain("낙서 달팽이");
  expect(localStorage.getItem("mytunes-visualization-mode")).toBe("sketch-snail");
});

it("cycles straight from jelly to the sketch trio without offering the removed characters", async () => {
  const button = await render("jelly");
  await act(async () => button.click());
  expect(button.dataset.visualization).toBe("sketch-snail");
  const visited = new Set<string | undefined>();
  for (let i = 0; i < 8; i++) {
    visited.add(button.dataset.visualization);
    await act(async () => button.click());
  }
  expect(visited.size).toBe(8);
  expect(visited.has("snail")).toBe(false);
  expect(visited.has("neko")).toBe(false);
  expect(button.dataset.visualization).toBe("sketch-snail");
});
