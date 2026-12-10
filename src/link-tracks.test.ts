import { expect, it } from "vitest";
import { linkIdentity, uniqueLinkTracks } from "./link-tracks";
import { createYouTubeTrack } from "./youtube";

it("identifies video aliases consistently and distinguishes full videos and ranges", () => {
  const full = createYouTubeTrack("M7lc1UVf-VE", "Full");
  const alias = { ...full, id: "alias", url: "https://youtu.be/M7lc1UVf-VE?t=10" };
  const first = { ...full, id: "first", youtubeStart: 0, youtubeEnd: 10 };
  const second = { ...first, id: "second", youtubeEnd: 20 };
  expect(linkIdentity(alias)).toBe(linkIdentity(full));
  expect(uniqueLinkTracks([alias, first, { ...first, id: "duplicate" }, second], [full]))
    .toEqual([first, second]);
  expect(uniqueLinkTracks([full], [first])).toEqual([full]);
});

it("keeps distinct direct URLs and ignores non-link tracks when finding duplicates", () => {
  const url = { ...createYouTubeTrack("M7lc1UVf-VE", ""), source: "url" as const, url: "https://example.com/a.mp3" };
  const other = { ...url, id: "other", url: "https://example.com/b.mp3" };
  expect(uniqueLinkTracks([url, other, { ...other, id: "duplicate" }], [url]))
    .toEqual([other]);
  expect(uniqueLinkTracks([url], [{ ...url, source: "local" }])).toEqual([url]);
});

it("deduplicates Dropbox preview, raw and direct file URLs without depending on the filename", () => {
  const file = { ...createYouTubeTrack("M7lc1UVf-VE", ""), source: "url" as const, url: "https://www.dropbox.com/scl/fi/file-id/song.mp3?rlkey=key&dl=0" };
  const direct = { ...file, id: "direct", url: "https://dl.dropboxusercontent.com/scl/fi/file-id/노래.mp3?rlkey=key" };
  expect(linkIdentity(direct)).toBe(linkIdentity(file));
  expect(uniqueLinkTracks([direct], [file])).toEqual([]);
  expect(linkIdentity({ ...direct, url: "https://dl.dropboxusercontent.com/scl/fi/other-id/song.mp3" })).not.toBe(linkIdentity(file));
});
