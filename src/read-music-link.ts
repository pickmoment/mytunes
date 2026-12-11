import { assertPlayableAudio, isAudioValidationError } from "./audio-support";
import type { Track } from "./types";
import { analyzeAudio, fetchAudio, readTrack } from "./audio";
import { clearInvalidBpm } from "./bpm-policy";
import { AppError } from "./app-errors";
import { createYouTubeTrack, readYouTubeMetadata, youtubeVideoId } from "./youtube";
import { normalizeDropboxUrl } from "./dropbox";
import { applyAnalysis } from "./track-updates";

export async function analyzeLinkTrack(track: Track, blob: Blob): Promise<Track> {
  let analyzed = { ...clearInvalidBpm(track) };
  try {
    if (!analyzed.bpm) {
      const info = await analyzeAudio(blob);
      analyzed = {
        ...analyzed,
        duration: info.duration,
        bpm: info.bpm,
        bpmSource: info.bpm ? "analysis" : undefined,
        note:
          analyzed.bpmRepairPending && info.bpm
            ? "비정상 BPM 태그 대신 음악 파일을 직접 분석한 추정값입니다."
            : analyzed.note,
      };
    }
    analyzed.analysis = "done";
    if (!analyzed.bpm)
      analyzed.note =
        "일정한 비트를 찾지 못했습니다. BPM을 직접 입력할 수 있어요.";
  } catch (e) {
    analyzed.analysis = "unavailable";
    analyzed.note =
      e instanceof AppError && (e.code === "audio-too-large" || e.code === "audio-analysis-timeout")
        ? e.message
        : "브라우저에서 분석할 수 없는 형식입니다. 재생과 BPM 직접 입력을 시도해 보세요.";
  }
  return applyAnalysis(track, analyzed);
}

export async function readMusicLink(input: string, customTitle = ""): Promise<{track: Track; blob?: Blob; metadataLoaded?: boolean}> {
  const url = new URL(normalizeDropboxUrl(input));
  const videoId = youtubeVideoId(url.href);
  if (videoId) {
    const metadata = await readYouTubeMetadata(videoId).catch(() => undefined);
    return {track: createYouTubeTrack(videoId, customTitle, metadata), metadataLoaded: !!metadata};
  }
  let name = url.pathname.split("/").filter(Boolean).pop() || "링크 음악";
  try { name = decodeURIComponent(name); } catch { /* Keep encoded filename. */ }
  let blob: Blob | undefined;
  let track: Track;
  try {
    blob = await fetchAudio(url.href);
    track = await readTrack(blob, name, "url", url.href);
  } catch (error) {
    if (isAudioValidationError(error) || (error instanceof AppError && error.code === "not-audio")) throw error;
    await assertPlayableAudio(url.href);
    track = {
      id: crypto.randomUUID(), title: name.replace(/\.[^.]+$/, ""), artist: "알 수 없는 아티스트", album: "", genre: "", duration: 0,
      source: "url", url: url.href, format: "LINK", size: 0, favorite: false, addedAt: Date.now(), analysis: "unavailable",
      note: "CORS 정책 또는 서버 응답으로 태그와 BPM을 읽지 못했습니다. 직접 재생을 시도하거나 정보를 편집해 주세요.",
    };
  }
  if (customTitle.trim() && customTitle.trim() !== track.title) { track.title = customTitle.trim(); track.userEdits = {...track.userEdits, title: track.title}; }
  return {track, blob};
}
