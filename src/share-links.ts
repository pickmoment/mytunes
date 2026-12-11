import { deflateSync, Inflate } from "fflate";
import type { Track } from "./types";
import { isLinkTrack, uniqueLinkTracks } from "./link-tracks";
import { MAX_SHARE_BYTES, readSharePayload, sharePayloads } from "./share-payload";

const MAX_URL = 8000;
function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function inflateLimited(bytes: Uint8Array): string {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  const inflater = new Inflate((chunk, final) => {
    size += chunk.byteLength;
    if (size > MAX_SHARE_BYTES) throw new Error("공유 목록이 너무 큽니다.");
    text += decoder.decode(chunk, { stream: !final });
  });
  for (let offset = 0; offset < bytes.length; offset += 1024)
    inflater.push(bytes.subarray(offset, offset + 1024), offset + 1024 >= bytes.length);
  return text;
}
export async function createShareUrl(tracks: Track[], base: string): Promise<string> {
  const links = uniqueLinkTracks(tracks.filter(isLinkTrack));
  if (!links.length) throw new Error("공유할 링크 음악을 선택해 주세요.");
  let encoding = "3j";
  let bytes: Uint8Array<ArrayBufferLike> = new Uint8Array();
  const choose = (candidate: Uint8Array, compressed: boolean) => {
    if (!bytes.length || candidate.length < bytes.length) { bytes = candidate; encoding = compressed ? "3r" : "3j"; }
  };
  for (const payload of sharePayloads(links)) {
    const plain = new TextEncoder().encode(payload);
    choose(plain, false);
    choose(deflateSync(plain, { level: 9, mem: 8 }), true);
    // Browser zlib and level-9 fflate differ; keep whichever produces fewer bytes.
    if (typeof CompressionStream !== "undefined") {
      try {
        const zlib = new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
        choose(zlib.subarray(2, -4), true);
      } catch { /* The bundled compressor works without browser compression APIs. */ }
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
  const match = value?.match(/^3([jr])\.([\w-]+)$/);
  if (!match) throw new Error("공유 링크가 올바르지 않거나 지원하지 않는 형식입니다.");
  try {
    const binary = atob(match[2].replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const payload = match[1] === "r" ? inflateLimited(bytes) : new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (new TextEncoder().encode(payload).byteLength > MAX_SHARE_BYTES) throw new Error("공유 목록이 너무 큽니다.");
    return uniqueLinkTracks(readSharePayload(payload));
  } catch {
    throw new Error("공유 링크를 읽지 못했어요. 주소가 잘리지 않았는지 확인해 주세요.");
  }
}
