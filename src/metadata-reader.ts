import type { IAudioMetadata, IOptions } from "music-metadata";
import { AppError } from "./app-errors";
import { withTimeout } from "./task-timeout";

export const METADATA_TIMEOUT_MS = 15000;
export async function readAudioMetadata(blob: Blob, options: IOptions): Promise<IAudioMetadata> {
  // Parse containers outside the UI thread. A malformed MP4/M4A atom can make a
  // parser loop synchronously; a Promise timeout alone cannot interrupt that.
  const worker = new Worker(new URL("./metadata.worker.ts", import.meta.url), { type: "module" });
  try {
    return await withTimeout(() => new Promise<IAudioMetadata>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<{ metadata?: IAudioMetadata; error?: string }>) => {
        if (event.data.metadata) resolve(event.data.metadata);
        else reject(new Error(event.data.error || "음악 파일의 태그를 읽지 못했습니다."));
      };
      worker.onerror = () => reject(new Error("음악 파일의 태그를 읽지 못했습니다."));
      worker.onmessageerror = () => reject(new Error("음악 파일의 태그를 전달하지 못했습니다."));
      worker.postMessage({ blob, options });
    }), METADATA_TIMEOUT_MS, new AppError("metadata-timeout", "곡 정보 읽기 시간이 초과되어 파일명으로 추가했어요. 음악 디테일에서 정보를 다시 확인할 수 있어요."));
  } finally {
    worker.terminate();
  }
}
