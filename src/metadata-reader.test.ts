vi.mock("./audio-support", () => ({ assertPlayableAudio: vi.fn().mockResolvedValue(undefined) }));
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { METADATA_TIMEOUT_MS, readAudioMetadata } from "./metadata-reader";
import { readTrack } from "./audio";

let worker: {
  onmessage?: (event: { data: unknown }) => void;
  onerror?: () => void;
  onmessageerror?: () => void;
  postMessage: ReturnType<typeof vi.fn>;
  terminate: ReturnType<typeof vi.fn>;
};
beforeEach(() => {
  vi.useFakeTimers();
  worker = { postMessage: vi.fn(), terminate: vi.fn() };
  vi.stubGlobal("Worker", class { constructor() { return worker; } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it("terminates a stalled M4A parser and returns a filename fallback without losing the source", async () => {
  const blob = new Blob(["malformed MP4 atoms"], {type: "audio/mp4"});
  const pending = readTrack(blob, "문제 파일.m4a", "local");
  await vi.advanceTimersByTimeAsync(METADATA_TIMEOUT_MS);
  const track = await pending;
  expect(track).toMatchObject({title: "문제 파일", source: "local", format: "M4A", blob, note: expect.stringContaining("시간이 초과")});
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("preserves artwork bytes, lyrics and duration from a successful parser and clears its timer", async () => {
  const metadata = {common: {title: "Title", picture: [{format: "image/png", data: new Uint8Array([1,2,3])}], lyrics: [{text: "Lyrics"}]}, format: {duration: 123}, native: {}};
  const pending = readTrack(new Blob(), "song.m4a", "local");
  await vi.advanceTimersByTimeAsync(0);
  worker.onmessage!({data: {metadata}});
  const track = await pending;
  expect(track).toMatchObject({title: "Title", duration: 123, artwork: "data:image/png;base64,AQID", lyrics: {text: "Lyrics"}});
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("cleans up when the parser crashes or cannot clone its result", async () => {
  const pending = readAudioMetadata(new Blob(), {duration: true});
  const assertion = expect(pending).rejects.toThrow("태그");
  await vi.advanceTimersByTimeAsync(0);
  worker.onmessageerror!();
  await assertion;
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
