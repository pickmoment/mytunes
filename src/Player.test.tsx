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
  const playback = {
    audioRef, audioEvents: {},
    getAudioElement: () => audioRef.current, getMediaElement: () => audioRef.current,
    volume: 1, duration, playbackRate: 1, repeat: 0, sleepSeconds: 0,
  } as unknown as Playback;
  const render = (current?: Track) => act(async () => root.render(<Player
    playback={playback} current={current} theme="dark" hasResults={true} lyricsOpen={false} queueOpen={false}
    onFavorite={() => {}} onReconnectFolder={() => {}} onAddMarker={async () => true}
    onDeleteMarker={async () => true} onRenameMarker={async () => true}
    setLyricsOpen={() => {}} setQueueOpen={() => {}}
  />));
  const cleanup = async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); };
  return { container, audioRef, render, cleanup };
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
