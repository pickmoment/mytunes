// Keep the experimental picker API local; unsupported browsers retain file uploads.
export interface MusicFileHandle {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
  queryPermission(options: { mode: "read" }): Promise<PermissionState>;
}
export interface MusicDirectoryHandle {
  kind: "directory";
  name: string;
  values(): AsyncIterableIterator<MusicFileHandle | MusicDirectoryHandle>;
  isSameEntry(other: MusicDirectoryHandle): Promise<boolean>;
}
export interface LinkedAudioFile {
  id: string;
  folderId: string;
  directoryHandle: MusicDirectoryHandle;
  fileHandle: MusicFileHandle;
}
type PickerWindow = Window & { showDirectoryPicker?: (options: { mode: "read"; id: string }) => Promise<MusicDirectoryHandle> };
export function supportsFolderLinking() {
  return typeof window !== "undefined" && typeof (window as PickerWindow).showDirectoryPicker === "function";
}
export function pickMusicFolder() {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker) throw new Error("폴더 연결은 데스크톱 Chrome·Edge에서 사용할 수 있어요. 파일 추가를 이용해 주세요.");
  // Called directly from the click handler, before any asynchronous storage work.
  return picker.call(window, { mode: "read", id: "mytunes-music" });
}
export async function* folderAudioFiles(directory: MusicDirectoryHandle, prefix = ""): AsyncGenerator<{ handle: MusicFileHandle; path: string }> {
  for await (const entry of directory.values()) {
    const path = prefix + entry.name;
    if (entry.kind === "directory") yield* folderAudioFiles(entry, path + "/");
    else if (/\.(mp3|flac|wav|m4a|ogg|oga|opus|aac|aif|aiff|webm|mp4)$/i.test(entry.name)) yield { handle: entry, path };
  }
}
export async function readLinkedAudio(file: LinkedAudioFile): Promise<File> {
  try {
    if (await file.fileHandle.queryPermission({ mode: "read" }) !== "granted")
      throw new Error("permission");
    return await file.fileHandle.getFile();
  } catch {
    throw new Error("원본 파일에 접근할 수 없어요. 음악 추가 → 폴더 연결에서 같은 폴더를 다시 선택해 주세요. 파일을 이동·삭제했다면 원래 위치도 확인해 주세요.");
  }
}
