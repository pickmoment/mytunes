import { parseBlob } from "music-metadata";
import type { IOptions } from "music-metadata";

self.onmessage = async (event: MessageEvent<{ blob: Blob; options: IOptions }>) => {
  try {
    const metadata = await parseBlob(event.data.blob, event.data.options);
    self.postMessage({ metadata });
  } catch {
    self.postMessage({ error: "음악 파일의 태그를 읽지 못했습니다." });
  }
};
