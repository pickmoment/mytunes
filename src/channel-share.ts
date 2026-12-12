import { deflateSync, Inflate } from "fflate";
import { parseYouTubeChannel, sameYouTubeChannel } from "./youtube-channels";
import type { YouTubeChannel } from "./youtube-channels";

const MAX_URL = 8000;
const MAX_BYTES = 64 * 1024;
const MAX_CHANNELS = 200;
const CHANNEL_ID = /^UC[\w-]{22}$/;

export function uniqueSharedChannels(channels: YouTubeChannel[], existing: YouTubeChannel[] = []): YouTubeChannel[] {
  const result: YouTubeChannel[] = [];
  for (const channel of channels) {
    const parsed = parseYouTubeChannel(channel.url);
    const id = typeof channel.channelId === "string" && CHANNEL_ID.test(channel.channelId) ? channel.channelId : parsed.channelId;
    const clean: YouTubeChannel = {
      ...(id ? parseYouTubeChannel(`https://www.youtube.com/channel/${id}`) : parsed),
      name: typeof channel.name === "string" ? channel.name.trim().slice(0, 100) || parsed.name : parsed.name,
    };
    if (![...existing, ...result].some(item => sameYouTubeChannel(item, clean))) result.push(clean);
  }
  return result;
}

function base64url(bytes: Uint8Array) {
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createChannelShareUrl(channels: YouTubeChannel[], base: string): string {
  const clean = uniqueSharedChannels(channels);
  if (!clean.length) throw new Error("공유할 채널을 선택해 주세요.");
  if (clean.length > MAX_CHANNELS) throw new Error("한 번에 최대 200개 채널을 공유할 수 있어요.");
  const rows = clean.map(channel => [channel.channelId || decodeURIComponent(new URL(channel.url).pathname.slice(1)), channel.name]);
  const plain = new TextEncoder().encode(JSON.stringify({ version: 1, channels: rows }));
  if (plain.byteLength > MAX_BYTES) throw new Error("공유할 채널 수를 줄여 주세요.");
  const compressed = deflateSync(plain, { level: 9 });
  const useCompression = compressed.byteLength < plain.byteLength;
  const url = new URL(base);
  url.search = "";
  url.hash = `channels=1${useCompression ? "r" : "j"}.${base64url(useCompression ? compressed : plain)}`;
  if (url.href.length > MAX_URL) throw new Error("공유 링크가 너무 길어요. 채널을 나눠서 공유해 주세요.");
  return url.href;
}

export function readChannelShareHash(hash: string): YouTubeChannel[] {
  if (hash.length > MAX_URL) throw new Error("공유 링크가 너무 깁니다. 채널을 나눠서 전달받아 주세요.");
  try {
    const value = new URLSearchParams(hash.replace(/^#/, "")).get("channels");
    const match = value?.match(/^1([jr])\.([\w-]+)$/);
    if (!match) throw new Error();
    const bytes = Uint8Array.from(atob(match[2].replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let payload = "";
    if (match[1] === "r") {
      let size = 0;
      const inflater = new Inflate((chunk, final) => {
        size += chunk.byteLength;
        if (size > MAX_BYTES) throw new Error();
        payload += decoder.decode(chunk, { stream: !final });
      });
      for (let offset = 0; offset < bytes.length; offset += 512)
        inflater.push(bytes.subarray(offset, offset + 512), offset + 512 >= bytes.length);
    } else {
      if (bytes.byteLength > MAX_BYTES) throw new Error();
      payload = decoder.decode(bytes);
    }
    const data: unknown = JSON.parse(payload);
    if (!data || typeof data !== "object") throw new Error();
    const packet = data as Record<string, unknown>;
    if (packet.version !== 1 || !Array.isArray(packet.channels) || !packet.channels.length || packet.channels.length > MAX_CHANNELS) throw new Error();
    return uniqueSharedChannels(packet.channels.map((row: unknown) => {
      if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== "string" || typeof row[1] !== "string" || row[1].length > 100) throw new Error();
      const parsed = parseYouTubeChannel(CHANNEL_ID.test(row[0]) ? `https://www.youtube.com/channel/${row[0]}` : row[0]);
      return { ...parsed, name: row[1] };
    }));
  } catch { throw new Error("채널 공유 링크를 읽지 못했어요. 주소가 잘리지 않았는지 확인해 주세요."); }
}
