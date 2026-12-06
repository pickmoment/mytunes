import type { Track } from "./types";
import { isLinkTrack, linkIdentity } from "./link-tracks";
import { MAX_SHARE_BYTES, readSharePayload, sharePayloads } from "./share-payload";

const MAX_URL = 8000;
const compressionFormats = { g: "gzip", d: "deflate", r: "deflate-raw" } as const;
function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function readLimited(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_SHARE_BYTES) { await reader.cancel(); throw new Error("공유 목록이 너무 큽니다."); }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally { reader.releaseLock(); }
}
export async function createShareUrl(tracks: Track[], base: string): Promise<string> {
  const seen = new Set<string>();
  const links = tracks.filter(track => {
    if (!isLinkTrack(track)) return false;
    const key = linkIdentity(track);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!links.length) throw new Error("공유할 링크 음악을 선택해 주세요.");
  let encoding = "2j";
  let bytes: Uint8Array<ArrayBuffer> = new Uint8Array();
  for (const payload of sharePayloads(links)) {
    const plain = new TextEncoder().encode(payload);
    if (!bytes.length || plain.length < bytes.length) { encoding = "2j"; bytes = plain; }
    if (typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined") continue;
    for (const [code, format] of Object.entries(compressionFormats)) {
      // Format support varies by browser. Only emit a format this browser can read.
      try {
        new DecompressionStream(format);
        const compressed = new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer());
        if (compressed.length < bytes.length) { encoding = `2${code}`; bytes = compressed; }
      } catch { /* Try the next supported format, keeping the plain fallback. */ }
    }
  }
  const url = new URL(base);
  url.search = "";
  url.hash = `share=${encoding}.${base64url(bytes)}`;
  if (url.href.length > MAX_URL) throw new Error("공유 링크가 너무 길어요. 곡 수를 줄이거나 JSON 파일로 내보내 주세요.");
  return url.href;
}
export async function readShareHash(hash: string): Promise<Track[]> {
  if (hash.length > MAX_URL) throw new Error("공유 링크가 너무 깁니다. JSON 파일로 전달받아 주세요.");
  const value = new URLSearchParams(hash.replace(/^#/, "")).get("share");
  const match = value?.match(/^2([jgdr])\.([\w-]+)$/);
  if (!match) throw new Error("공유 링크가 올바르지 않거나 지원하지 않는 형식입니다.");
  try {
    const binary = atob(match[2].replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    let stream = new Blob([bytes]).stream();
    if (match[1] !== "j") {
      if (typeof DecompressionStream === "undefined") throw new Error("현재 브라우저에서 이 공유 링크를 읽을 수 없어요. 최신 브라우저로 열어 주세요.");
      try { stream = stream.pipeThrough(new DecompressionStream(compressionFormats[match[1] as keyof typeof compressionFormats])); }
      catch { throw new Error("현재 브라우저에서 이 공유 링크를 읽을 수 없어요. 최신 브라우저로 열어 주세요."); }
    }
    const tracks = readSharePayload(await readLimited(stream));
    const seen = new Set<string>();
    return tracks.filter(track => { const key = linkIdentity(track); if (seen.has(key)) return false; seen.add(key); return true; });
  } catch (error) {
    if (error instanceof Error && error.message.includes("브라우저")) throw error;
    throw new Error("공유 링크를 읽지 못했어요. 주소가 잘리지 않았는지 확인해 주세요.");
  }
}
