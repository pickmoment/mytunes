// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TrackColumnSettings from "./TrackColumnSettings";
import TrackCollection from "./TrackCollection";
import { TRACK_COLUMNS_KEY, trackColumns, useTrackColumns } from "./useTrackColumns";
import type { Track } from "./types";

const track: Track = {
  id: "one", title: "Summer", artist: "Artist", album: "Lemonade", genre: "Pop",
  duration: 120, bpm: 120, source: "demo", format: "MP3", size: 0,
  favorite: false, addedAt: 1, analysis: "done", playCount: 7,
};
let container: HTMLDivElement;
let root: Root;
const startTrack = vi.fn(async () => {});
function Harness({ layout = "list", readOnly = false }: { layout?: "list" | "grid"; readOnly?: boolean }) {
  const settings = useTrackColumns();
  return <>
    <TrackColumnSettings {...settings} />
    <TrackCollection layout={layout} readOnly={readOnly} hiddenColumns={settings.hiddenColumns}
      results={[track]} playing={false} startTrack={startTrack}
      toggleTrackSelection={() => {}} toggleVisibleSelection={() => {}} />
  </>;
}
async function mount() { await act(async () => root.render(<Harness />)); }
async function click(element: Element) {
  await act(async () => {
    (element as HTMLElement).focus();
    (element as HTMLElement).click();
  });
}
function checkbox(label: string) {
  return [...document.querySelectorAll(".column-options label")]
    .find(element => element.textContent === label)!.querySelector("input")!;
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  startTrack.mockClear();
});

it("hides headers and matching cells, keeps playback, persists and restores all columns", async () => {
  await mount();
  await click(container.querySelector(".column-settings-trigger")!);
  for (const column of trackColumns) await click(checkbox(column.label));
  expect(container.querySelectorAll("thead th")).toHaveLength(3);
  expect(container.querySelectorAll("tbody td")).toHaveLength(3);
  expect(JSON.parse(localStorage.getItem(TRACK_COLUMNS_KEY)!)).toHaveLength(6);
  await click(document.querySelector('[aria-label="닫기"]')!);
  expect(document.activeElement).toBe(container.querySelector(".column-settings-trigger"));
  await click(container.querySelector('[aria-label="Summer 재생"]')!);
  expect(startTrack).toHaveBeenCalledWith("one", ["one"]);
  await act(async () => root.render(null));
  await mount();
  expect(container.querySelectorAll("thead th")).toHaveLength(3);
  await click(container.querySelector(".column-settings-trigger")!);
  await click([...document.querySelectorAll("button")].find(button => button.textContent === "모두 표시")!);
  expect(container.querySelectorAll("thead th")).toHaveLength(9);
  expect(container.querySelectorAll("tbody td")).toHaveLength(9);
  expect(localStorage.getItem(TRACK_COLUMNS_KEY)).toBe("[]");
});

it("renders the popup outside the collection container and restores focus after Escape", async () => {
  container.style.containerType = "inline-size";
  await mount();
  const trigger = container.querySelector<HTMLButtonElement>(".column-settings-trigger")!;
  await click(trigger);
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(document.body.querySelector(':scope > .modal-backdrop [role="dialog"]')).not.toBeNull();
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("restores known preferences, synchronizes other tabs and handles clearing storage", async () => {
  localStorage.setItem(TRACK_COLUMNS_KEY, JSON.stringify(["album", "unknown", "album", "duration"]));
  await mount();
  expect(container.querySelector("thead .album-cell")).toBeNull();
  expect(container.querySelector("tbody .time-cell")).toBeNull();
  expect(container.querySelectorAll("thead th")).toHaveLength(7);
  await act(async () => window.dispatchEvent(new StorageEvent("storage", {
    key: TRACK_COLUMNS_KEY, newValue: '["bpm"]',
  })));
  expect(container.querySelector("thead .album-cell")).not.toBeNull();
  expect(container.querySelector("tbody .bpm-cell")).toBeNull();
  await act(async () => window.dispatchEvent(new StorageEvent("storage", { key: null })));
  expect(container.querySelectorAll("thead th")).toHaveLength(9);
});

it.each(["invalid json", "null", "{}"])("falls back to visible columns for invalid storage: %s", async value => {
  localStorage.setItem(TRACK_COLUMNS_KEY, value);
  await mount();
  expect(container.querySelectorAll("thead th")).toHaveLength(9);
});

it("applies choices even if storage is blocked and reports that they cannot be saved", async () => {
  vi.stubGlobal("localStorage", {
    getItem: () => { throw Error("Blocked"); },
    setItem: () => { throw Error("Blocked"); },
  });
  await mount();
  await click(container.querySelector(".column-settings-trigger")!);
  await click(checkbox("앨범"));
  expect(container.querySelector("tbody .album-cell")).toBeNull();
  expect(document.querySelector('[role="status"]')?.textContent).toContain("설정을 저장할 수 없어요");
});

it("keeps grid metadata and channel columns independent of music column choices", async () => {
  localStorage.setItem(TRACK_COLUMNS_KEY, JSON.stringify(trackColumns.map(column => column.id)));
  await act(async () => root.render(<Harness layout="grid" />));
  expect(container.querySelector(".card-meta")?.textContent).toContain("120 BPM");
  await act(async () => root.render(<Harness readOnly />));
  expect(container.querySelector("thead .source-cell")).not.toBeNull();
  expect(container.querySelector("tbody .time-cell")).not.toBeNull();
  expect(container.querySelector("table")?.style.minWidth).toBe("");
});
