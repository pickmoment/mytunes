import { describe, expect, it } from "vitest";
import { exportLinkTracks, importLinkTracks, linkIdentity } from "./link-transfer";
import { createYouTubeTrack } from "./youtube";
import { createYouTubeSegments } from "./youtube-segments";
const video = { ...createYouTubeTrack("M7lc1UVf-VE", "Mix"), duration: 600, tags: ["Study"], favorite: true, playCount: 20 };
describe("portable link collections", () => {
  it("round-trips links and segments with metadata, but assigns fresh ids and excludes local files and history", () => {
    const segments = createYouTubeSegments(video, [{ title: "Part one", start: 20, end: 100 }]);
    const direct = { ...video, id: "direct", source: "url" as const, url: "https://example.com/music.mp3", artwork: "data:image/png;base64,YWJj", bpm: 120 };
    const file = exportLinkTracks([video, ...segments, direct, { ...video, source: "local", blob: new Blob(["local audio"]) }]);
    const exported = JSON.parse(file);
    expect(exported.tracks).toHaveLength(3);
    expect(exported.tracks[0]).not.toHaveProperty("playCount");
    expect(exported.tracks[0]).not.toHaveProperty("id");
    const restored = importLinkTracks(file);
    expect(restored[0]).toMatchObject({ title: "Mix", favorite: true, tags: ["Study"], duration: 600 });
    expect(restored[1]).toMatchObject({ title: "Part one", youtubeStart: 20, youtubeEnd: 100, duration: 80 });
    expect(restored[2]).toMatchObject({ source: "url", url: direct.url, bpm: 120, artwork: direct.artwork });
    expect(restored[0].id).not.toBe(video.id);
    expect(restored.every(track => track.blob === undefined && track.playCount === undefined)).toBe(true);
  });
  it("canonicalizes shared video links and gives separate identities to full videos and different segments", () => {
    const full = importLinkTracks(JSON.stringify({ format: "mytunes-links", version: 1, tracks: [{ source: "youtube", url: "https://youtu.be/M7lc1UVf-VE?si=shared", title: "Test" }] }))[0];
    expect(linkIdentity(full)).toBe(linkIdentity(video));
    expect(linkIdentity({ ...video, youtubeStart: 0, youtubeEnd: 10 })).not.toBe(linkIdentity(video));
  });
  it.each(["not json", '{}', '{"format":"mytunes-links","version":2,"tracks":[]}'])("rejects unsupported file %s", input => expect(() => importLinkTracks(input)).toThrow());
  it.each([
    { source: "local", url: "https://example.com/a.mp3" },
    { source: "url", url: "javascript:alert(1)" },
    { source: "youtube", url: "https://youtube.com/playlist?list=PL123" },
    { source: "youtube", url: video.url, youtubeStart: 10, youtubeEnd: 2 },
    { source: "url", url: "https://example.com/a.mp3", youtubeStart: 0, youtubeEnd: 2 },
  ])("rejects an invalid record without returning a partially imported collection", track => expect(() => importLinkTracks(JSON.stringify({format: "mytunes-links", version: 1, tracks: [JSON.parse(exportLinkTracks([video])).tracks[0], track]}))).toThrow());
});

it("preserves source segment plans without generating songs or copying the sender's visibility preference", () => {
  const source = {...video, hidden: true, youtubeSegments: [{title: "Saved only", start: 1, end: 20}]};
  const imported = importLinkTracks(exportLinkTracks([source]));
  expect(imported).toHaveLength(1);
  expect(imported[0].youtubeSegments).toEqual(source.youtubeSegments);
  expect(imported[0].hidden).toBeUndefined();
  expect(imported[0].youtubeStart).toBeUndefined();
});

it("round-trips named and unnamed markers and rejects malformed marker data", () => {
  const markers = [{ id: "a", time: 0 }, { id: "b", title: "Chorus", time: 30.125 }];
  expect(importLinkTracks(exportLinkTracks([{ ...video, markers }]))[0].markers).toEqual(markers);
  for (const invalid of [[{ id: "a", time: -1 }], [{ id: "a", time: 999 }], [{ time: 0 }], [{ id: "a", title: 2, time: 0 }]]) {
    const bundle = JSON.parse(exportLinkTracks([video]));
    bundle.tracks[0].markers = invalid;
    expect(() => importLinkTracks(JSON.stringify(bundle))).toThrow();
  }
});

it("normalizes shared Dropbox file URLs when importing portable collections", () => {
  const direct = { ...video, source: "url" as const, url: "https://www.dropbox.com/scl/fi/file-id/song.mp3?rlkey=key&dl=0" };
  const restored = importLinkTracks(exportLinkTracks([direct]))[0];
  expect(restored.url).toBe("https://dl.dropboxusercontent.com/scl/fi/file-id/song.mp3?rlkey=key");
  expect(restored.title).toBe(direct.title);
});
