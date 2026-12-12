import { deflateSync, inflateSync } from "fflate";
import { expect, it } from "vitest";
import { createChannelShareUrl, readChannelShareHash, uniqueSharedChannels } from "./channel-share";

const id = "UCabcdefghijklmnopqrstuv";
const first = { url: "https://www.youtube.com/@music", name: "음악 채널 🎵", channelId: id };
const encode = (packet: unknown) => `#channels=1j.${btoa(unescape(encodeURIComponent(JSON.stringify(packet)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;

it("round-trips Unicode names and stable channel IDs without keys, cached videos or old URL parameters", () => {
  const source = { ...first, apiKey: "never-share-this-key", checkedAt: 123, videos: [{ id: "M7lc1UVf-VE", title: "cached-video-title", artist: "Artist", publishedAt: "2026-12-12" }] };
  const url = new URL(createChannelShareUrl([source, { url: "https://www.youtube.com/@한글음악", name: "다른 채널" }], "https://example.com/mytunes/?key=secret#share=old"));
  expect(url.pathname).toBe("/mytunes/");
  expect(url.search).toBe("");
  expect(new URLSearchParams(url.hash.slice(1)).has("share")).toBe(false);
  const value = new URLSearchParams(url.hash.slice(1)).get("channels")!;
  const [format, body] = value.split(".");
  const bytes = Uint8Array.from(atob(body.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  const raw = new TextDecoder().decode(format === "1r" ? inflateSync(bytes) : bytes);
  expect(raw).not.toContain("never-share-this-key");
  expect(raw).not.toContain("cached-video-title");
  expect(raw).not.toContain("checkedAt");
  const result = readChannelShareHash(url.hash);
  expect(result[0]).toEqual({ url: `https://www.youtube.com/channel/${id}`, name: first.name, channelId: id });
  expect(result[1].name).toBe("다른 채널");
});

it("deduplicates handle aliases using known IDs and excludes existing registrations", () => {
  const alias = { url: `https://www.youtube.com/channel/${id}`, name: "Same channel" };
  expect(uniqueSharedChannels([first, alias])).toHaveLength(1);
  expect(uniqueSharedChannels([alias], [first])).toEqual([]);
  expect(uniqueSharedChannels([{ url: "https://youtube.com/@MUSIC/videos", name: "Music" }, { url: "https://youtube.com/@music", name: "Music" }])).toHaveLength(1);
});

it.each([
  "#channels=invalid",
  encode({ version: 2, channels: [["@music", "Music"]] }),
  encode({ version: 1, channels: [["https://youtube.com.evil.test/@music", "Fake"]] }),
  encode({ version: 1, channels: [["javascript:alert(1)", "Fake"]] }),
  encode({ version: 1, channels: [["@music", 123]] }),
  encode({ version: 1, channels: [] }),
])("rejects malformed or unsafe shared packets", hash => {
  expect(() => readChannelShareHash(hash)).toThrow();
});

it("bounds link size, channel count and decompressed content", () => {
  expect(() => createChannelShareUrl([], "https://example.com/")).toThrow();
  expect(() => createChannelShareUrl(Array.from({ length: 201 }, (_, index) => ({ url: `https://youtube.com/@channel${index}`, name: String(index) })), "https://example.com/")).toThrow("200");
  expect(() => readChannelShareHash(`#channels=${"a".repeat(8000)}`)).toThrow();
  const compressed = deflateSync(new TextEncoder().encode(" ".repeat(65537)));
  const encoded = btoa(Array.from(compressed, byte => String.fromCharCode(byte)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  expect(() => readChannelShareHash(`#channels=1r.${encoded}`)).toThrow();
});
