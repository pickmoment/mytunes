import { afterEach, expect, it, vi } from "vitest";
import { folderAudioFiles, pickMusicFolder, readLinkedAudio, requestLinkedAudioAccess, LocalFileAccessError, supportsFolderLinking, type MusicDirectoryHandle, type MusicFileHandle } from "./local-files";

function file(name: string): MusicFileHandle {
  return { kind: "file", name, getFile: vi.fn().mockResolvedValue(new Blob(["audio"])), queryPermission: vi.fn().mockResolvedValue("granted") };
}
function folder(name: string, entries: (MusicDirectoryHandle | MusicFileHandle)[]): MusicDirectoryHandle {
  return {
    kind: "directory", name, isSameEntry: vi.fn(),
    queryPermission: vi.fn().mockResolvedValue("granted"),
    requestPermission: vi.fn().mockResolvedValue("granted"),
    getDirectoryHandle: vi.fn(async name => {
      const entry = entries.find(entry => entry.kind === "directory" && entry.name === name);
      if (!entry) throw new DOMException("missing", "NotFoundError");
      return entry as MusicDirectoryHandle;
    }),
    getFileHandle: vi.fn(async name => {
      const entry = entries.find(entry => entry.kind === "file" && entry.name === name);
      if (!entry) throw new DOMException("missing", "NotFoundError");
      return entry as MusicFileHandle;
    }),
    async *values() { yield* entries; },
  };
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
  const linked = { id: "one", folderId: "folder", directoryHandle: folder("Music", [handle]), fileHandle: handle };
  await readLinkedAudio(linked);
  await readLinkedAudio(linked);
  expect(handle.getFile).toHaveBeenCalledTimes(2);
  vi.mocked(linked.directoryHandle.queryPermission).mockResolvedValue("prompt");
  await expect(readLinkedAudio(linked)).rejects.toMatchObject({reason: "permission"});
  expect(handle.getFile).toHaveBeenCalledTimes(2);
  expect(linked.directoryHandle.requestPermission).not.toHaveBeenCalled();
  expect(handle.queryPermission).not.toHaveBeenCalled();
  vi.mocked(linked.directoryHandle.queryPermission).mockResolvedValue("granted");
  vi.mocked(handle.getFile).mockRejectedValue(new DOMException("missing", "NotFoundError"));
  await expect(readLinkedAudio(linked)).rejects.toMatchObject({reason: "unavailable"});
});

it("requests read permission on the saved directory immediately without opening a picker", async () => {
  const directory = folder("Music", []);
  const linked = {id: "one", folderId: "folder", directoryHandle: directory, fileHandle: file("song.mp3")};
  const pending = requestLinkedAudioAccess(linked);
  expect(directory.requestPermission).toHaveBeenCalledWith({mode: "read"});
  expect(await pending).toBe("granted");
  vi.mocked(directory.requestPermission).mockResolvedValueOnce("denied");
  expect(await requestLinkedAudioAccess(linked)).toBe("denied");
});
it("distinguishes a permission revoked during getFile from a missing original", async () => {
  const handle = file("song.mp3");
  const linked = {id: "one", folderId: "folder", directoryHandle: folder("Music", [handle]), fileHandle: handle};
  vi.mocked(handle.getFile).mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
  const error = await readLinkedAudio(linked).catch(error => error);
  expect(error).toBeInstanceOf(LocalFileAccessError);
  expect(error).toMatchObject({reason: "permission", file: linked});
});

it("one root-folder grant unlocks multiple songs and nested folders without asking for file permissions", async () => {
  const first = file("하나.mp3"), second = file("둘.flac");
  const album = folder("앨범", [second]);
  const root = folder("음악", [first, album]);
  let permission: PermissionState = "prompt";
  vi.mocked(root.queryPermission).mockImplementation(async () => permission);
  vi.mocked(root.requestPermission).mockImplementation(async () => { permission = "granted"; return permission; });
  // Independently stored child handles may still report prompt. Reacquire the
  // files from the root instead of requesting permission on those handles.
  const oldFirst = file(first.name), oldSecond = file(second.name);
  vi.mocked(oldFirst.queryPermission).mockResolvedValue("prompt");
  vi.mocked(oldSecond.queryPermission).mockResolvedValue("prompt");
  const one = {id: "one", folderId: "music", directoryHandle: root, fileHandle: oldFirst};
  const two = {id: "two", folderId: "music", directoryHandle: {...root}, fileHandle: oldSecond};
  await expect(readLinkedAudio(one)).rejects.toMatchObject({reason: "permission"});
  await expect(readLinkedAudio(two, "앨범/둘.flac")).rejects.toMatchObject({reason: "permission"});
  expect(root.requestPermission).not.toHaveBeenCalled();
  await requestLinkedAudioAccess(one);
  await readLinkedAudio(one);
  await readLinkedAudio(two, "앨범/둘.flac");
  expect(root.requestPermission).toHaveBeenCalledOnce();
  expect(album.queryPermission).not.toHaveBeenCalled();
  expect(album.requestPermission).not.toHaveBeenCalled();
  expect(oldFirst.queryPermission).not.toHaveBeenCalled();
  expect(oldSecond.queryPermission).not.toHaveBeenCalled();
  expect(oldFirst.getFile).not.toHaveBeenCalled();
  expect(oldSecond.getFile).not.toHaveBeenCalled();
  expect(first.getFile).toHaveBeenCalledOnce();
  expect(second.getFile).toHaveBeenCalledOnce();
  // A later revocation must take effect even after a previous grant.
  permission = "denied";
  await expect(readLinkedAudio(two, "앨범/둘.flac")).rejects.toMatchObject({reason: "permission"});
});

it("keeps different imported folders independent even when their names match", async () => {
  const first = file("one.mp3"), second = file("two.mp3");
  const allowed = folder("음악", [first]), denied = folder("음악", [second]);
  vi.mocked(denied.queryPermission).mockResolvedValue("prompt");
  await readLinkedAudio({id: "one", folderId: "a", directoryHandle: allowed, fileHandle: first});
  await expect(readLinkedAudio({id: "two", folderId: "b", directoryHandle: denied, fileHandle: second})).rejects.toMatchObject({reason: "permission"});
  expect(denied.requestPermission).not.toHaveBeenCalled();
  expect(second.getFile).not.toHaveBeenCalled();
});

it("reports missing descendants and invalid relative paths without reading outside the imported folder", async () => {
  const directory = folder("음악", []);
  const linked = {id: "one", folderId: "music", directoryHandle: directory, fileHandle: file("missing.mp3")};
  await expect(readLinkedAudio(linked, "앨범/missing.mp3")).rejects.toMatchObject({reason: "unavailable"});
  for (const path of ["../song.mp3", "/song.mp3", "앨범//song.mp3", "./song.mp3"])
    await expect(readLinkedAudio(linked, path)).rejects.toMatchObject({reason: "unavailable"});
  expect(directory.getFileHandle).not.toHaveBeenCalled();
  expect(linked.fileHandle.getFile).not.toHaveBeenCalled();
});
