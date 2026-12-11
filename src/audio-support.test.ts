// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { assertPlayableAudio, PLAYABILITY_TIMEOUT_MS } from "./audio-support";

let audio: HTMLAudioElement;
let load: ReturnType<typeof vi.fn<() => void>>;
beforeEach(() => {
  vi.useFakeTimers();
  audio = document.createElement("audio");
  load = vi.fn<() => void>();
  audio.load = load;
  audio.play = vi.fn();
  const create = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag, options) => tag === "audio" ? audio : create(tag, options));
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {createObjectURL: vi.fn(() => "blob:probe"), revokeObjectURL: vi.fn()}));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it("accepts decoded media data silently and releases the file URL and loading element", async () => {
  const pending = assertPlayableAudio(new Blob(["audio"]));
  audio.dispatchEvent(new Event("loadeddata"));
  await expect(pending).resolves.toBeUndefined();
  expect(audio.play).not.toHaveBeenCalled();
  expect(audio.hasAttribute("src")).toBe(false);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:probe");
  expect(load).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});
it.each([3, 4])("rejects actual decoder/source error %s, regardless of the filename or MIME hint", async code => {
  const pending = assertPlayableAudio(new Blob(["bad"], {type: "audio/mpeg"}));
  const assertion = expect(pending).rejects.toMatchObject({code: "unsupported-audio"});
  Object.defineProperty(audio, "error", {configurable: true, value: {code}});
  audio.dispatchEvent(new Event("error"));
  await assertion;
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it.each(["audioTracks", "mozHasAudio", "webkitAudioDecodedByteCount"])("rejects video-only data identified by %s", async property => {
  const pending = assertPlayableAudio(new Blob());
  const assertion = expect(pending).rejects.toMatchObject({code: "unsupported-audio"});
  Object.defineProperty(audio, property, {configurable: true, value: property === "audioTracks" ? {length: 0} : property === "mozHasAudio" ? false : 0});
  audio.dispatchEvent(new Event("loadeddata"));
  await assertion;
});
it("does not mistake a network failure for an unsupported format and cleans up remote probes", async () => {
  const pending = assertPlayableAudio("https://example.com/song.mp3");
  const assertion = expect(pending).rejects.toMatchObject({code: "audio-validation-failed"});
  Object.defineProperty(audio, "error", {configurable: true, value: {code: 2}});
  audio.dispatchEvent(new Event("error"));
  await assertion;
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  expect(audio.hasAttribute("src")).toBe(false);
});
it("rejects a stalled probe on time and ignores later events", async () => {
  const pending = assertPlayableAudio(new Blob());
  const assertion = expect(pending).rejects.toMatchObject({code: "audio-validation-timeout"});
  await vi.advanceTimersByTimeAsync(PLAYABILITY_TIMEOUT_MS);
  await assertion;
  audio.dispatchEvent(new Event("loadeddata"));
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

function simpleFormat(overrides: Partial<import("music-metadata").IFormat> = {}): import("music-metadata").IFormat {
  return {tagTypes: [], trackInfo: [], container: "MPEG", codec: "MPEG 1 Layer 3", hasAudio: true, hasVideo: false, numberOfChannels: 2, sampleRate: 44100, duration: 180, ...overrides};
}
it.each([
  [simpleFormat(), "audio/mpeg"],
  [simpleFormat({container: "FLAC", codec: "FLAC", lossless: true, bitsPerSample: 24}), "audio/flac"],
  [simpleFormat({container: "WAVE", codec: "PCM", lossless: true, bitsPerSample: 16}), 'audio/wav; codecs="1"'],
] as const)("skips loading only for clearly supported ordinary audio: %j", async (format, mime) => {
  audio.canPlayType = vi.fn(() => "probably" as const);
  await assertPlayableAudio(new Blob(["audio"]), format);
  expect(audio.canPlayType).toHaveBeenCalledWith(mime);
  expect(load).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(audio.play).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
it.each([
  ["MP4/M4A", simpleFormat({container: "isom/mp42", codec: "MPEG-4/AAC"})],
  ["Ogg", simpleFormat({container: "Ogg", codec: "Opus"})],
  ["WebM", simpleFormat({container: "WebM", codec: "Opus"})],
  ["different MPEG layer", simpleFormat({codec: "MPEG 1 Layer 2"})],
  ["compressed WAV", simpleFormat({container: "WAVE", codec: "ADPCM", bitsPerSample: 16, lossless: false})],
  ["unusual PCM depth", simpleFormat({container: "WAVE", codec: "PCM", bitsPerSample: 32, lossless: true})],
  ["surround", simpleFormat({numberOfChannels: 6})],
  ["unusual sample rate", simpleFormat({sampleRate: 384000})],
  ["missing audio info", simpleFormat({hasAudio: undefined})],
  ["missing channels", simpleFormat({numberOfChannels: undefined})],
  ["missing duration", simpleFormat({duration: undefined})],
  ["video present", simpleFormat({hasVideo: true})],
] as const)("keeps the media probe for %s", async (_name, format) => {
  audio.canPlayType = vi.fn(() => "probably" as const);
  const pending = assertPlayableAudio(new Blob(["audio"]), format);
  expect(URL.createObjectURL).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledOnce();
  audio.dispatchEvent(new Event("loadeddata"));
  await pending;
});
it.each(["", "maybe"] as const)("keeps the real probe when browser support is only '%s'", async support => {
  audio.canPlayType = vi.fn(() => support);
  const pending = assertPlayableAudio(new Blob(["audio"]), simpleFormat());
  expect(load).toHaveBeenCalledOnce();
  audio.dispatchEvent(new Event("loadeddata"));
  await pending;
});
it("does not trust metadata claims from a remote URL or bypass probes after a metadata failure", async () => {
  audio.canPlayType = vi.fn(() => "probably" as const);
  let pending = assertPlayableAudio("https://example.com/song.mp3", simpleFormat());
  expect(load).toHaveBeenCalledOnce();
  audio.dispatchEvent(new Event("loadeddata"));
  await pending;
  pending = assertPlayableAudio(new Blob(["unknown"]));
  expect(URL.createObjectURL).toHaveBeenCalledOnce();
  audio.dispatchEvent(new Event("loadeddata"));
  await pending;
});
