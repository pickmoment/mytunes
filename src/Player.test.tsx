// @vitest-environment happy-dom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import Player from "./Player";
import type { Playback } from "./usePlayback";
import type { Track } from "./types";

vi.mock("./PlayerWaveform", () => ({ default: () => null }));
vi.mock("./useCoverColors", () => ({ useCoverColors: () => ({ enabled: false, style: {}, setEnabled: () => {} }) }));

const track: Track = {
  id: "a", title: "First", artist: "Artist", album: "", genre: "", duration: 180,
  source: "url", url: "https://example.com/song.mp3", format: "MP3", size: 0,
  favorite: false, addedAt: 0, analysis: "done",
};

function setupPlayer(duration = 180) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const audioRef = createRef<HTMLAudioElement>();
  const moveToMarker = vi.fn();
  const playback = {
    audioRef, audioEvents: {},
    getAudioElement: () => audioRef.current, getMediaElement: () => audioRef.current,
    volume: 1, duration, playbackRate: 1, repeat: 0, sleepSeconds: 0, moveToMarker,
  } as unknown as Playback;
  const render = (current?: Track) => act(async () => root.render(<Player
    playback={playback} current={current} theme="dark" hasResults={true} lyricsOpen={false} queueOpen={false}
    onFavorite={() => {}} onReconnectFolder={() => {}} onAddMarker={async () => true}
    onDeleteMarker={async () => true} onRenameMarker={async () => true}
    setLyricsOpen={() => {}} setQueueOpen={() => {}}
  />));
  const cleanup = async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); };
  return { container, audioRef, moveToMarker, render, cleanup };
}

it("keeps one marker trigger and one position control when switching tracks", async () => {
  const { container, render, cleanup } = setupPlayer();
  try {
    for (const current of [undefined, track, { ...track, id: "b" }, track, undefined]) {
      await render(current);
      expect(container.querySelectorAll(".marker-trigger")).toHaveLength(1);
      expect(container.querySelectorAll(".position-trigger")).toHaveLength(1);
    }
  } finally { await cleanup(); }
});

it("shows the reached marker below the artist and updates it during playback and seeking", async () => {
  const { container, audioRef, render, cleanup } = setupPlayer();
  const withMarkers = { ...track, markers: [{ id: "a", time: 10, title: "Intro" }, { id: "b", time: 30 }] };
  const markerLabel = () => container.querySelector(".player-track-text > .player-current-marker");
  const move = (time: number, event: string) => act(async () => {
    const audio = audioRef.current!;
    audio.currentTime = time;
    audio.dispatchEvent(new Event(event));
  });
  try {
    await render(withMarkers);
    audioRef.current!.dataset.trackId = track.id;
    expect(markerLabel()).toBeNull();
    await move(10, "timeupdate");
    expect(markerLabel()?.previousElementSibling?.textContent).toBe("Artist");
    expect(markerLabel()?.textContent).toBe("Intro");
    await move(29.9, "timeupdate");
    expect(markerLabel()?.textContent).toBe("Intro");
    await move(30, "timeupdate");
    expect(markerLabel()?.textContent).toBe("2번 마커");
    await move(12, "seeked");
    expect(markerLabel()?.textContent).toBe("Intro");
    await move(5, "seeked");
    expect(markerLabel()).toBeNull();
    await move(30, "timeupdate");
    await render({ ...withMarkers, id: "different-track" });
    expect(markerLabel()).toBeNull();
    await render(track);
    expect(markerLabel()).toBeNull();
  } finally { await cleanup(); }
});

it("updates the tab title for the current song and marker and restores the app title when playback is cleared", async () => {
  const originalTitle = document.title;
  document.title = "mytunes — 내 음악, 나만의 흐름";
  const { audioRef, render, cleanup } = setupPlayer();
  const withMarkers = { ...track, markers: [{ id: "intro", time: 10, title: "Intro" }, { id: "verse", time: 30 }] };
  const move = (position: number, event: string) => act(async () => {
    const audio = audioRef.current!;
    audio.dataset.trackId = track.id;
    audio.currentTime = position;
    audio.dispatchEvent(new Event(event));
  });
  try {
    await render(withMarkers);
    expect(document.title).toBe("First — mytunes");
    await move(10, "timeupdate");
    expect(document.title).toBe("Intro · First — mytunes");
    await move(30, "timeupdate");
    expect(document.title).toBe("2번 마커 · First — mytunes");
    await move(5, "seeked");
    expect(document.title).toBe("First — mytunes");
    await move(30, "seeked");
    await render({ ...withMarkers, id: "another-track", title: "Next" });
    expect(document.title).toBe("Next — mytunes");
    await render();
    expect(document.title).toBe("mytunes — 내 음악, 나만의 흐름");
  } finally {
    await cleanup();
    document.title = originalTitle;
  }
});

it.each([[180, ["0%", "25%", "100%"]], [0, []]] as const)(
  "positions marker ticks on the slider for a playback duration of %s",
  async (duration, positions) => {
    const { container, render, cleanup } = setupPlayer(duration);
    const withMarkers = { ...track, duration: 240, markers: [
      { id: "end", time: 180 }, { id: "out-of-range", time: 220 }, { id: "quarter", time: 45 }, { id: "start", time: 0 },
    ] };
    const ticks = () => [...container.querySelectorAll<HTMLElement>(".progress-track > .progress-marker")].map(tick => tick.style.left);
    try {
      await render(withMarkers);
      expect(container.querySelectorAll('input[aria-label="재생 위치"]')).toHaveLength(1);
      expect(ticks()).toEqual(positions);
      await render(track);
      expect(ticks()).toEqual([]);
    } finally { await cleanup(); }
  },
);

it("uses the same scale for the progress fill and marker ticks", async () => {
  const { container, audioRef, render, cleanup } = setupPlayer();
  const withMarker = { ...track, markers: [{ id: "early", time: 18 }] };
  try {
    await render(withMarker);
    await act(async () => {
      const audio = audioRef.current!;
      audio.currentTime = 18;
      audio.dispatchEvent(new Event("seeked"));
    });
    const rail = container.querySelector(".progress-track")!;
    expect(rail.querySelector<HTMLElement>(".progress-fill")?.style.width).toBe("10%");
    expect(rail.querySelector<HTMLElement>(".progress-marker")?.style.left).toBe("10%");
  } finally { await cleanup(); }
});

it("previews the marker at the pointer position measured on the visible rail", async () => {
  const { container, render, cleanup } = setupPlayer(100);
  const withMarkers = { ...track, markers: [{ id: "intro", time: 20, title: "Intro" }, { id: "verse", time: 60 }] };
  const tooltip = () => container.querySelector('[role="tooltip"]');
  try {
    await render(withMarkers);
    const rail = container.querySelector<HTMLElement>(".progress-track")!;
    vi.spyOn(rail, "getBoundingClientRect").mockReturnValue(new DOMRect(110, 0, 200, 3));
    const input = container.querySelector<HTMLInputElement>('input[aria-label="재생 위치"]')!;
    const hover = (clientX: number, pointerType = "mouse") => act(async () => {
      input.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType, clientX }));
    });
    await hover(149);
    expect(tooltip()).toBeNull();
    await hover(150, "touch");
    expect(tooltip()).toBeNull();
    await hover(150);
    expect(tooltip()?.textContent).toBe("Intro");
    expect(input.getAttribute("aria-describedby")).toBe(tooltip()?.id);
    await hover(230);
    expect(tooltip()?.textContent).toBe("2번 마커");
    await act(async () => input.dispatchEvent(new PointerEvent("pointerout", { bubbles: true })));
    expect(tooltip()).toBeNull();
    await hover(150);
    await render({ ...withMarkers, id: "another-track" });
    expect(tooltip()).toBeNull();
  } finally { await cleanup(); }
});

it("keeps quick marker navigation in place and enables only directions with a reachable marker", async () => {
  const { container, audioRef, moveToMarker, render, cleanup } = setupPlayer();
  const withMarkers = { ...track, markers: [{ id: "first", time: 5 }, { id: "last", time: 30 }] };
  const navigation = () => container.querySelector(".quick-marker-navigation");
  const jumpTo = (position: number) => act(async () => {
    const audio = audioRef.current!;
    audio.dataset.trackId = track.id;
    audio.currentTime = position;
    audio.dispatchEvent(new Event("timeupdate"));
  });
  try {
    await render();
    expect(navigation()?.previousElementSibling?.getAttribute("aria-label")).toBe("현재 위치에 마커 추가");
    const previous = navigation()!.querySelector<HTMLButtonElement>('[aria-label="이전 마커"]')!;
    const next = navigation()!.querySelector<HTMLButtonElement>('[aria-label="다음 마커"]')!;
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(true);
    await render(withMarkers);
    await jumpTo(1);
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    await act(async () => next.click());
    expect(moveToMarker).toHaveBeenLastCalledWith(1);
    await jumpTo(30);
    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(true);
    await act(async () => previous.click());
    expect(moveToMarker).toHaveBeenLastCalledWith(-1);
    await render(track);
    expect(navigation()?.firstElementChild).toBe(previous);
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(true);
  } finally { await cleanup(); }
});
