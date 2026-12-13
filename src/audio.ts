import type { IFormat } from "music-metadata";
import { assertPlayableAudio } from "./audio-support";
import { readAudioMetadata } from "./metadata-reader";
import { withTimeout } from "./task-timeout";
import type { Track } from "./types";
import { clearInvalidBpm, isPlausibleBpm } from "./bpm-policy";
import { extractEmbeddedLyrics, LYRICS_VERSION } from "./lyrics";
import { captureTrackInfo } from "./track-info";
import { storage } from "./storage";
import { AppError } from "./app-errors";
import { normalizeDropboxUrl } from "./dropbox";
import { repairTagEncoding } from "./tag-encoding";

export async function resolveAudioBlob(track: Track): Promise<Blob | undefined> {
  if (track.source === "youtube") return undefined;
  if (track.blob) return track.blob;
  if (track.source === "local") return storage.blob(track.id);
  return track.url ? fetchAudio(track.url) : undefined;
}
const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
export async function readTrack(
  blob: Blob,
  name: string,
  source: Track["source"],
  url?: string,
): Promise<Track> {
  let parsedFormat: IFormat | undefined;
  const track: Track = {
    id: crypto.randomUUID(),
    title: name.replace(/\.[^.]+$/, "") || "제목 없는 트랙",
    fileName: name,
    artist: "알 수 없는 아티스트",
    album: "",
    genre: "",
    duration: 0,
    source,
    url,
    blob: source === "local" ? blob : undefined,
    format: name.split(".").pop()?.toUpperCase().slice(0, 8) || "AUDIO",
    size: blob.size,
    favorite: false,
    addedAt: Date.now(),
    analysis: "pending",
  };
  try {
    const { common, format, native } = await readAudioMetadata(blob, {
      duration: true,
    });
    parsedFormat = format;
    if (format.hasAudio === false || (format.hasVideo === true && (format.numberOfChannels ?? 0) <= 0 && (format.sampleRate ?? 0) <= 0))
      throw new AppError("unsupported-audio", "오디오 트랙이 없는 파일은 추가할 수 없어요.");
    track.title = common.title || track.title;
    track.artist = common.artist || track.artist;
    track.album = common.album || "";
    track.genre = common.genre?.[0] || "";
    track.year = common.year;
    track.lyrics = extractEmbeddedLyrics(common.lyrics, native);
    track.lyricsVersion = LYRICS_VERSION;
    track.lyricsStatus = track.lyrics ? "found" : "none";
    track.duration = format.duration || 0;
    track.format = (
      name.match(
        /\.(mp3|m4a|mp4|flac|wav|ogg|oga|opus|aac|aif|aiff|webm)$/i,
      )?.[1] ||
      format.container ||
      format.codec ||
      "AUDIO"
    )
      .split("/")[0]
      .toUpperCase()
      .slice(0, 12);
    if (common.bpm !== undefined) {
      track.bpm = isPlausibleBpm(common.bpm)
        ? Math.round(common.bpm)
        : common.bpm;
      track.bpmSource = "tag";
    }
    const picture = common.picture?.[0];
    if (
      picture &&
      picture.data.length < 3_000_000 &&
      /^image\/(jpeg|png|webp|gif)$/i.test(picture.format)
    )
      track.artwork = `data:${picture.format};base64,${toBase64(picture.data)}`;
  } catch (error) {
    if (error instanceof AppError && error.code === "unsupported-audio") throw error;
    track.note = error instanceof AppError && error.code === "metadata-timeout"
      ? error.message
      : "일부 태그를 읽지 못했습니다. 트랙 정보에서 직접 편집할 수 있어요.";
  }
  await assertPlayableAudio(blob, parsedFormat);
  const cleaned = clearInvalidBpm(track);
  return { ...cleaned, initialInfo: captureTrackInfo(cleaned) };
}
export async function readInitialTrackInfo(track: Track) {
  if (track.source !== "url" && track.initialInfo && track.initialInfo.analysis !== "pending")
    return repairTagEncoding(track.initialInfo);
  const blob = track.source === "url" && track.url
    ? await fetchAudio(track.url, true)
    : await resolveAudioBlob(track);
  if (!blob) throw new Error("원본 음악 파일을 찾을 수 없습니다.");
  let name = track.fileName || (blob instanceof File ? blob.name : "");
  if (!name && track.url) {
    try {
      name = decodeURIComponent(
        new URL(track.url).pathname.split("/").pop() || "",
      );
    } catch {}
  }
  const original = await readTrack(
    blob,
    name || `${track.title}.${track.format.toLowerCase()}`,
    track.source,
    track.url,
  );
  if (!original.lyricsStatus)
    throw new Error("원본 파일의 정보를 읽지 못했습니다.");
  if (!original.bpm) {
    try {
      const info = await analyzeAudio(blob);
      original.bpm = info.bpm;
      original.bpmSource = info.bpm ? "analysis" : undefined;
      original.analysis = "done";
    } catch {
      original.analysis = "unavailable";
    }
  } else original.analysis = "done";
  return captureTrackInfo(original);
}
export async function readEmbeddedLyrics(blob: Blob) {
  const metadata = await readAudioMetadata(blob, { duration: false, skipCovers: true });
  return extractEmbeddedLyrics(metadata.common.lyrics, metadata.native);
}
export const ANALYSIS_TIMEOUT_MS = 30000;
export async function analyzeAudio(
  blob: Blob,
): Promise<{ bpm?: number; duration: number }> {
  if (blob.size > 100 * 1024 * 1024)
    throw new AppError("audio-too-large", "100MB를 초과해 자동 BPM 분석을 건너뛰었습니다.");
  const context = new AudioContext();
  const stopped = new AbortController();
  let worker: Worker | undefined;
  try {
    return await withTimeout(async () => {
      const bytes = await blob.arrayBuffer();
      stopped.signal.throwIfAborted();
      const buffer = await context.decodeAudioData(bytes);
      stopped.signal.throwIfAborted();
      const length = Math.min(buffer.duration, 120);
      if (!Number.isFinite(length) || length <= 0) throw new Error("음원 길이를 확인할 수 없습니다.");
      const offline = new OfflineAudioContext(1, Math.ceil(length * 11025), 11025);
      const input = offline.createBufferSource();
      input.buffer = buffer;
      const lowpass = offline.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 180;
      input.connect(lowpass);
      lowpass.connect(offline.destination);
      input.start(0, Math.min(10, Math.max(0, buffer.duration - length)));
      const rendered = await offline.startRendering();
      stopped.signal.throwIfAborted();
      const samples = rendered.getChannelData(0).slice();
      const bpm = await new Promise<number | undefined>((resolve, reject) => {
        worker = new Worker(new URL("./bpm.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (event) => resolve(event.data);
        worker.onerror = () => reject(new Error("BPM 분석 실패"));
        worker.onmessageerror = () => reject(new Error("BPM 분석 결과를 읽지 못했습니다."));
        worker.postMessage({ samples, sampleRate: rendered.sampleRate }, [samples.buffer]);
      });
      return { bpm, duration: buffer.duration };
    }, ANALYSIS_TIMEOUT_MS, new AppError("audio-analysis-timeout", "음원 해독·BPM 분석 시간이 초과되어 자동 분석을 건너뛰었어요. 재생을 시도하거나 BPM을 직접 입력해 주세요."));
  } finally {
    stopped.abort();
    worker?.terminate();
    // A decoder's close() can also stall. Start releasing it without making the
    // folder import wait for the browser's cleanup or a late decode completion.
    try { void context.close().catch(() => {}); } catch { /* Already closed. */ }
  }
}
export async function fetchAudio(url: string, fresh = false): Promise<Blob> {
  const response = await fetch(normalizeDropboxUrl(url), { signal: AbortSignal.timeout(20000), ...(fresh ? { cache: "no-store" as const } : {}) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = response.headers.get("content-type") || "";
  if (type.includes("text/") || type.includes("application/json"))
    throw new AppError("not-audio", "음악 파일이 아닌 웹 페이지 주소입니다.");
  if (Number(response.headers.get("content-length")) > 100 * 1024 * 1024)
    throw new AppError("audio-too-large", "100MB를 초과하는 링크는 재생만 지원합니다.");
  const reader = response.body?.getReader();
  if (!reader) return response.blob();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 100 * 1024 * 1024)
        throw new AppError("audio-too-large", "100MB를 초과하는 링크는 재생만 지원합니다.");
      chunks.push(new Uint8Array(value));
    }
  } catch (error) {
    await reader.cancel();
    throw error;
  }
  return new Blob(chunks, { type });
}
