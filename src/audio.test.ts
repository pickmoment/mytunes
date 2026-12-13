vi.mock("./audio-support", () => ({ assertPlayableAudio: vi.fn().mockResolvedValue(undefined) }));
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { parseBlob } = vi.hoisted(() => ({ parseBlob: vi.fn() }));
vi.mock("./metadata-reader", () => ({ readAudioMetadata: parseBlob }));
import { analyzeAudio, fetchAudio, readInitialTrackInfo, readTrack } from "./audio";
import type { Track } from "./types";

beforeEach(() => vi.resetAllMocks());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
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

it("repairs cached original Korean tags on reset without altering the saved track or user edits", async () => {
  const initialInfo = { title: "ÇÑ±Û", artist: "ÇÑ±Û", album: "", genre: "", analysis: "done" as const };
  const existing: Track = { id: "legacy", title: "직접 수정한 제목", artist: "Artist", album: "", genre: "", source: "local", duration: 1, format: "MP3", size: 0, favorite: true, addedAt: 1, analysis: "done", initialInfo };
  expect(await readInitialTrackInfo(existing)).toMatchObject({ title: "한글", artist: "한글" });
  expect(parseBlob).not.toHaveBeenCalled();
  expect(existing.title).toBe("직접 수정한 제목");
  expect(initialInfo.title).toBe("ÇÑ±Û");
});

describe("bounded audio analysis", () => {
  function decoder() {
    const context = { decodeAudioData: vi.fn(), close: vi.fn().mockResolvedValue(undefined) };
    vi.stubGlobal("AudioContext", class { constructor() { return context; } });
    return context;
  }
  it("times out a stalled M4A decoder, starts cleanup, and blocks late rendering", async () => {
    vi.useFakeTimers();
    const context = decoder();
    let finish!: (buffer: {duration: number}) => void;
    context.decodeAudioData.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const offline = vi.fn();
    vi.stubGlobal("OfflineAudioContext", offline);
    // A stuck close() must not hold the import queue either.
    context.close.mockReturnValue(new Promise(() => {}));
    const assertion = expect(analyzeAudio(new Blob(["M4A"]))).rejects.toMatchObject({code: "audio-analysis-timeout"});
    await vi.advanceTimersByTimeAsync(30000);
    await assertion;
    expect(context.close).toHaveBeenCalledOnce();
    finish({duration: 120});
    await vi.advanceTimersByTimeAsync(0);
    expect(offline).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("also bounds file byte reads and does not decode after a late read", async () => {
    vi.useFakeTimers();
    const context = decoder();
    let finish!: (bytes: ArrayBuffer) => void;
    const blob = {size: 5, arrayBuffer: () => new Promise<ArrayBuffer>(resolve => { finish = resolve; })} as Blob;
    const assertion = expect(analyzeAudio(blob)).rejects.toMatchObject({code: "audio-analysis-timeout"});
    await vi.advanceTimersByTimeAsync(30000);
    await assertion;
    finish(new ArrayBuffer(5));
    await vi.advanceTimersByTimeAsync(0);
    expect(context.decodeAudioData).not.toHaveBeenCalled();
    expect(context.close).toHaveBeenCalledOnce();
  });
  it("bounds offline rendering as part of the same deadline", async () => {
    vi.useFakeTimers();
    const context = decoder();
    context.decodeAudioData.mockResolvedValue({duration: 120});
    const input = { connect: vi.fn(), start: vi.fn(), buffer: undefined };
    const filter = { connect: vi.fn(), frequency: {value: 0} };
    vi.stubGlobal("OfflineAudioContext", class {
      createBufferSource() { return input; }
      createBiquadFilter() { return filter; }
      startRendering() { return new Promise(() => {}); }
    });
    const assertion = expect(analyzeAudio(new Blob(["audio"]))).rejects.toMatchObject({code: "audio-analysis-timeout"});
    await vi.advanceTimersByTimeAsync(30000);
    await assertion;
    expect(context.close).toHaveBeenCalledOnce();
  });
});

it.each(["stalled", "success"])("cleans up a %s BPM worker within the complete analysis deadline", async (mode) => {
  vi.useFakeTimers();
  const close = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("AudioContext", class {
    decodeAudioData() { return Promise.resolve({duration: 20}); }
    close = close;
  });
  vi.stubGlobal("OfflineAudioContext", class {
    createBufferSource() { return {connect() {}, start() {}}; }
    createBiquadFilter() { return {connect() {}, frequency: {value: 0}}; }
    startRendering() { return Promise.resolve({getChannelData: () => new Float32Array([0,1,0]), sampleRate: 11025}); }
  });
  const worker = {terminate: vi.fn(), onmessage: undefined as undefined | ((event: {data: number}) => void), postMessage: vi.fn()};
  vi.stubGlobal("Worker", class { constructor() { return worker; } });
  const pending = analyzeAudio(new Blob(["audio"]));
  const assertion = mode === "stalled" ? expect(pending).rejects.toMatchObject({code: "audio-analysis-timeout"}) : expect(pending).resolves.toEqual({duration: 20, bpm: 110});
  await vi.advanceTimersByTimeAsync(0);
  if (mode === "success") worker.onmessage!({data: 110});
  else await vi.advanceTimersByTimeAsync(30000);
  await assertion;
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([{hasAudio: false}, {hasAudio: true, hasVideo: true, trackInfo: [{codecName: "avc1"}]}])("rejects a file whose parsed tracks contain no audio: %j", async format => {
  parseBlob.mockResolvedValue({common: {}, format});
  await expect(readTrack(new Blob(), "video.mp4", "local")).rejects.toMatchObject({code: "unsupported-audio"});
});
