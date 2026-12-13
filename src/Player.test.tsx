// @vitest-environment happy-dom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import Player from "./Player";
import type { Playback } from "./usePlayback";
import type { Track } from "./types";

vi.mock("./PlayerWaveform", () => ({ default: () => null }));
vi.mock("./useCoverColors", () => ({ useCoverColors: () => ({ enabled: false, style: {}, setEnabled: () => {} }) }));
vi.mock("./useAudioPosition", () => ({ useAudioPosition: () => 10 }));

it("keeps one marker trigger and one position control when switching tracks", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const playback = {
    audioRef: createRef<HTMLAudioElement>(), audioEvents: {},
    getAudioElement: () => null, getMediaElement: () => null,
    volume: 1, duration: 180, playbackRate: 1, repeat: 0, sleepSeconds: 0,
  } as unknown as Playback;
  const track: Track = {
    id: "a", title: "First", artist: "Artist", album: "", genre: "", duration: 180,
    source: "url", url: "https://example.com/song.mp3", format: "MP3", size: 0,
    favorite: false, addedAt: 0, analysis: "done",
  };
  const render = (current?: Track) => act(async () => root.render(<Player
    playback={playback} current={current} theme="dark" hasResults={true} lyricsOpen={false} queueOpen={false}
    onFavorite={() => {}} onReconnectFolder={() => {}} onAddMarker={async () => true}
    onDeleteMarker={async () => true} onRenameMarker={async () => true}
    setLyricsOpen={() => {}} setQueueOpen={() => {}}
  />));
  try {
    for (const current of [undefined, track, { ...track, id: "b" }, track, undefined]) {
      await render(current);
      expect(container.querySelectorAll(".marker-trigger")).toHaveLength(1);
      expect(container.querySelectorAll(".position-trigger")).toHaveLength(1);
    }
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals(); }
});
