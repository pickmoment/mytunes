import { afterEach, expect, it, vi } from "vitest";
import { folderAudioFiles, pickMusicFolder, readLinkedAudio, supportsFolderLinking, type MusicDirectoryHandle, type MusicFileHandle } from "./local-files";

function file(name: string): MusicFileHandle {
  return { kind: "file", name, getFile: vi.fn().mockResolvedValue(new Blob(["audio"])), queryPermission: vi.fn().mockResolvedValue("granted") };
}
function folder(name: string, entries: (MusicDirectoryHandle | MusicFileHandle)[]): MusicDirectoryHandle {
  return { kind: "directory", name, isSameEntry: vi.fn(), async *values() { yield* entries; } };
}
afterEach(() => vi.unstubAllGlobals());
it("walks nested folders, keeps Korean paths, and excludes non-audio files", async () => {
  const root = folder("음악", [file("한글.MP3"), file("cover.jpg"), folder("앨범", [file("둘.flac"), file("readme.txt")])]);
  const found = [];
  for await (const entry of folderAudioFiles(root)) found.push(entry);
  expect(found.map(entry => entry.path)).toEqual(["한글.MP3", "앨범/둘.flac"]);
  expect(found.every(entry => vi.mocked(entry.handle.getFile).mock.calls.length === 0)).toBe(true);
});
it("uses a read-only picker directly and detects unsupported browsers", async () => {
  vi.stubGlobal("window", {});
  expect(supportsFolderLinking()).toBe(false);
  expect(() => pickMusicFolder()).toThrow("파일 추가");
  const selected = folder("Music", []);
  const picker = vi.fn().mockResolvedValue(selected);
  vi.stubGlobal("window", { showDirectoryPicker: picker });
  expect(supportsFolderLinking()).toBe(true);
  const pending = pickMusicFolder();
  expect(picker).toHaveBeenCalledWith({ mode: "read", id: "mytunes-music" });
  expect(await pending).toBe(selected);
});
it("reads a fresh original file on each use without requesting permissions in the background", async () => {
  const handle = file("song.mp3");
  const linked = { id: "one", folderId: "folder", directoryHandle: folder("Music", []), fileHandle: handle };
  await readLinkedAudio(linked);
  await readLinkedAudio(linked);
  expect(handle.getFile).toHaveBeenCalledTimes(2);
  vi.mocked(handle.queryPermission).mockResolvedValue("prompt");
  await expect(readLinkedAudio(linked)).rejects.toThrow("같은 폴더를 다시 선택");
  expect(handle.getFile).toHaveBeenCalledTimes(2);
  vi.mocked(handle.queryPermission).mockResolvedValue("granted");
  vi.mocked(handle.getFile).mockRejectedValue(new DOMException("missing", "NotFoundError"));
  await expect(readLinkedAudio(linked)).rejects.toThrow("이동·삭제");
});
