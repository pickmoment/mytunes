import type { IFormat } from "music-metadata";
import { AppError } from "./app-errors";

export const PLAYABILITY_TIMEOUT_MS = 10000;
export function isAudioValidationError(error: unknown): error is AppError {
  return error instanceof AppError && ["unsupported-audio", "audio-validation-timeout", "audio-validation-failed"].includes(error.code);
}

// Only ordinary, fully identified mono/stereo audio gets the cheap capability
// check. Containers with codec choices (MP4, M4A, Ogg, WebM), unusual audio and
// incomplete/failed metadata always take the bounded media probe below.
function simpleAudioMime(format: IFormat): string | undefined {
  const duration = format.duration ?? 0;
  const sampleRate = format.sampleRate ?? 0;
  if (format.hasAudio !== true || format.hasVideo === true ||
      ![1, 2].includes(format.numberOfChannels ?? 0) ||
      !Number.isFinite(duration) || duration <= 0 ||
      !Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 192000) return;
  if (format.container === "MPEG" && /^MPEG (?:1|2(?:\.5)?) Layer 3$/.test(format.codec ?? "") &&
      [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000].includes(sampleRate)) return "audio/mpeg";
  if (format.container === "FLAC" && format.codec === "FLAC" && format.lossless === true &&
      [8, 16, 24].includes(format.bitsPerSample ?? 0)) return "audio/flac";
  if (format.container === "WAVE" && format.codec === "PCM" && format.lossless === true &&
      [8, 16].includes(format.bitsPerSample ?? 0)) return 'audio/wav; codecs="1"';
}

// Use parsed audio structure plus an explicit browser capability answer for
// ordinary formats; otherwise probe the actual browser media pipeline.
// Never call play(): the check must be silent and independent of autoplay policy.
export function assertPlayableAudio(source: Blob | string, format?: IFormat): Promise<void> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    const mime = typeof source !== "string" && format ? simpleAudioMime(format) : undefined;
    if (mime && audio.canPlayType(mime) === "probably") {
      resolve();
      return;
    }
    const objectUrl = typeof source === "string" ? undefined : URL.createObjectURL(source);
    let settled = false;
    const finish = (error?: AppError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeEventListener("loadeddata", loaded);
      audio.removeEventListener("error", failed);
      audio.removeAttribute("src");
      try { audio.load(); } catch { /* Release what the browser could allocate. */ }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (error) reject(error); else resolve();
    };
    const loaded = () => {
      const info = audio as HTMLAudioElement & { audioTracks?: { length: number }; mozHasAudio?: boolean; webkitAudioDecodedByteCount?: number };
      if (info.audioTracks?.length === 0 || info.mozHasAudio === false || info.webkitAudioDecodedByteCount === 0)
        finish(new AppError("unsupported-audio", "오디오 트랙이 없는 파일은 추가할 수 없어요."));
      else finish();
    };
    const failed = () => finish(audio.error?.code === 3 || audio.error?.code === 4
      ? new AppError("unsupported-audio", "이 브라우저에서 재생할 수 없는 형식이거나 손상된 음악 파일입니다.")
      : new AppError("audio-validation-failed", "음원을 읽지 못해 재생 가능 여부를 확인하지 못했어요. 파일 또는 링크를 확인해 주세요."));
    const timer = setTimeout(() => finish(new AppError("audio-validation-timeout", "재생 확인 시간이 초과되어 추가하지 않았어요. 파일 또는 링크를 확인한 뒤 다시 시도해 주세요.")), PLAYABILITY_TIMEOUT_MS);
    audio.preload = "auto";
    audio.addEventListener("loadeddata", loaded);
    audio.addEventListener("error", failed);
    try {
      audio.src = objectUrl ?? source as string;
      audio.load();
    } catch { failed(); }
  });
}
