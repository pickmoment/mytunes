import { expect, it } from "vitest";
import { dropboxFile, normalizeDropboxUrl } from "./dropbox";

it.each(["dl=0", "dl=1", "raw=1", "st=tracking&dl=0"])("normalizes modern shared links with %s while preserving the access key", query => {
  expect(normalizeDropboxUrl(`https://www.dropbox.com/scl/fi/file-id/노래.mp3?rlkey=secret&${query}`))
    .toBe("https://dl.dropboxusercontent.com/scl/fi/file-id/%EB%85%B8%EB%9E%98.mp3?rlkey=secret");
});

it("supports legacy links and leaves canonical URLs stable", () => {
  const direct = "https://dl.dropboxusercontent.com/s/file-id/music.mp3";
  expect(normalizeDropboxUrl("https://dropbox.com/s/file-id/music.mp3?dl=0#preview")).toBe(direct);
  expect(normalizeDropboxUrl(direct)).toBe(direct);
  expect(dropboxFile(new URL(direct))).toEqual({ kind: "s", id: "file-id" });
});

it.each([
  "https://example.com/song.mp3?dl=0",
  "https://www.dropbox.com.example.com/s/file/music.mp3?dl=0",
  "https://www.dropbox.com/scl/fo/folder-id/folder?dl=0",
  "https://www.dropbox.com/home",
  "ftp://www.dropbox.com/s/file/music.mp3",
])("does not mistake other URLs or folders for shared files: %s", input => {
  expect(normalizeDropboxUrl(input)).toBe(input);
  expect(dropboxFile(new URL(input))).toBeUndefined();
});
