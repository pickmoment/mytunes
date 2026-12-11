import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { parseBlob } = vi.hoisted(() => ({ parseBlob: vi.fn() }));
vi.mock("music-metadata", () => ({ parseBlob }));
import { analyzeAudio, fetchAudio, readInitialTrackInfo, readTrack } from "./audio";
import type { Track } from "./types";

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllGlobals());
describe("BPM tag import", () => {
  it.each([19200, 0, -108, Infinity, NaN, 39.9, 240.1])(
    "routes an invalid %s BPM tag to audio analysis",
    async (bpm) => {
      parseBlob.mockResolvedValue({
        common: { title: "My song", bpm },
        format: { duration: 15 },
      });
      const result = await readTrack(new Blob(["audio"]), "song.mp3", "local");
      expect(result.bpm).toBeUndefined();
      expect(result.bpmSource).toBeUndefined();
      expect(result.analysis).toBe("pending");
      expect(result.bpmRepairPending).toBe(true);
      expect(result.title).toBe("My song");
    },
  );
  it("retains a legitimate fast tag and rounds decimal tags only after validation", async () => {
    parseBlob.mockResolvedValue({ common: { bpm: 192.2 }, format: {} });
    const result = await readTrack(new Blob(), "song.mp3", "local");
    expect(result.bpm).toBe(192);
    expect(result.bpmSource).toBe("tag");
    expect(result.bpmRepairPending).not.toBe(true);
  });
});

describe("audio error codes", () => {
  it("fetches Dropbox shared files from the direct domain with the access key intact", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("audio", { headers: { "content-type": "audio/mpeg" } })));
    const blob = await fetchAudio("https://www.dropbox.com/scl/fi/file-id/song.mp3?rlkey=key&st=tracking&dl=0");
    expect(fetch).toHaveBeenCalledWith("https://dl.dropboxusercontent.com/scl/fi/file-id/song.mp3?rlkey=key", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(blob.type).toBe("audio/mpeg");
  });
  it("identifies a web page response without parsing display text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html></html>", {
      headers: { "content-type": "text/html" },
    })));
    await expect(fetchAudio("https://example.com/page")).rejects.toMatchObject({ code: "not-audio" });
  });
  it("rejects oversized analysis before creating an audio context", async () => {
    const blob = { size: 100 * 1024 * 1024 + 1 } as Blob;
    await expect(analyzeAudio(blob)).rejects.toMatchObject({ code: "audio-too-large" });
  });
  it("identifies oversized URL responses from content-length", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", {
      headers: { "content-type": "audio/mpeg", "content-length": String(100 * 1024 * 1024 + 1) },
    })));
    await expect(fetchAudio("https://example.com/large.mp3")).rejects.toMatchObject({ code: "audio-too-large" });
  });
  it("cancels an oversized stream even when content-length is unavailable", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const reader = { read: vi.fn().mockResolvedValue({ done: false, value: { byteLength: 100 * 1024 * 1024 + 1 } }), cancel };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true, headers: new Headers({ "content-type": "audio/mpeg" }),
      body: { getReader: () => reader },
    }));
    await expect(fetchAudio("https://example.com/large.mp3")).rejects.toMatchObject({ code: "audio-too-large" });
    expect(cancel).toHaveBeenCalledOnce();
  });
});

it("refreshes all Dropbox metadata from the source even when initial values were cached", async () => {
  const existing: Track = { id: "track", source: "url", url: "https://www.dropbox.com/scl/fi/file/song.mp3?rlkey=key&dl=0", title: "Old", artist: "Old", album: "Old", genre: "Old", duration: 1, format: "LINK", size: 0, favorite: true, addedAt: 1, analysis: "done", artwork: "old-cover", lyrics: {text: "Old lyrics", lines: []} };
  existing.initialInfo = { title: "Cached", artist: "Cached", album: "Cached", genre: "Cached", analysis: "done" };
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("audio", {headers: {"content-type": "audio/mpeg"}})));
  parseBlob.mockResolvedValue({ common: {title: "Fresh", artist: "Artist", album: "Album", genre: ["Jazz"], year: 2026, bpm: 110, picture: [{format: "image/png", data: new Uint8Array([1,2,3])}], lyrics: [{text: "Fresh lyrics"}]}, format: {duration: 123, container: "MPEG"} });
  const fresh = await readInitialTrackInfo(existing);
  expect(fetch).toHaveBeenCalledWith("https://dl.dropboxusercontent.com/scl/fi/file/song.mp3?rlkey=key", expect.objectContaining({cache: "no-store"}));
  expect(fresh).toMatchObject({title: "Fresh", artist: "Artist", album: "Album", genre: "Jazz", year: 2026, bpm: 110, bpmSource: "tag", duration: 123, format: "MP3", size: 5, artwork: "data:image/png;base64,AQID", lyrics: {text: "Fresh lyrics"}, lyricsStatus: "found", analysis: "done"});
  parseBlob.mockResolvedValue({common: {bpm: 100}, format: {duration: 90, container: "MPEG"}});
  const removed = await readInitialTrackInfo(existing);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(removed).toHaveProperty("artwork", undefined);
  expect(removed).toHaveProperty("lyrics", undefined);
  expect(removed.lyricsStatus).toBe("none");
  expect(existing.title).toBe("Old");
  expect(existing.artwork).toBe("old-cover");
});
