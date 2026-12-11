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
  queryPermission(options: { mode: "read" }): Promise<PermissionState>;
  requestPermission(options: { mode: "read" }): Promise<PermissionState>;
  getDirectoryHandle(name: string): Promise<MusicDirectoryHandle>;
  getFileHandle(name: string): Promise<MusicFileHandle>;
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
export class LocalFileAccessError extends Error {
  constructor(readonly file: LinkedAudioFile, readonly reason: "permission" | "unavailable") {
    super(reason === "permission"
      ? "음악 폴더에 접근할 권한이 필요해요. 폴더 접근 허용 버튼을 눌러 주세요."
      : "원본 파일을 찾거나 읽을 수 없어요. 파일 위치를 확인한 뒤 같은 폴더를 다시 연결해 주세요.");
    this.name = "LocalFileAccessError";
  }
}
function accessError(file: LinkedAudioFile, error: unknown): LocalFileAccessError {
  if (error instanceof LocalFileAccessError) return error;
  return new LocalFileAccessError(file,
    error instanceof DOMException && error.name === "NotAllowedError" ? "permission" : "unavailable");
}
// Invoke from a button click with an already loaded handle, before awaiting any
// storage work, so the browser still has the required transient user activation.
export function requestLinkedAudioAccess(file: LinkedAudioFile): Promise<PermissionState> {
  return file.directoryHandle.requestPermission({ mode: "read" });
}
export async function readLinkedAudio(file: LinkedAudioFile, path = file.fileHandle.name): Promise<File> {
  try {
    if (await file.directoryHandle.queryPermission({ mode: "read" }) !== "granted")
      throw new LocalFileAccessError(file, "permission");
    // Resolve through the imported root so all descendants use its permission,
    // including file handles that were saved independently in IndexedDB.
    const parts = path.split("/");
    if (parts.some(part => !part || part === "." || part === ".."))
      throw new LocalFileAccessError(file, "unavailable");
    let directory = file.directoryHandle;
    for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part);
    const handle = await directory.getFileHandle(parts[parts.length - 1]);
    return await handle.getFile();
  } catch (error) {
    throw accessError(file, error);
  }
}
