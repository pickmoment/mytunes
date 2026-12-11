// @vitest-environment happy-dom
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLibrary } from "./useLibrary";
import { useLibraryImport } from "./useLibraryImport";
import { storage } from "./storage";
import { analyzeAudio, fetchAudio, readTrack } from "./audio";
import type { FormEvent } from "react";
import { exportLinkTracks } from "./link-transfer";
import { createYouTubeTrack } from "./youtube";
import { readYouTubeMetadata } from "./youtube";
import { AppError } from "./app-errors";
import { assertPlayableAudio } from "./audio-support";
vi.mock("./audio-support", async importOriginal => ({...await importOriginal<typeof import("./audio-support")>(), assertPlayableAudio: vi.fn()}));
import type { Playlist, Track } from "./types";

vi.mock("./storage", () => ({
  storage: {
    patchTrack: vi.fn(), tracks: vi.fn(), playlists: vi.fn(), addTrack: vi.fn(), addTracks: vi.fn(), completeAnalysis: vi.fn(), linkedFiles: vi.fn(), addLinkedTrack: vi.fn(), reconnectFile: vi.fn(),
  }
}));
vi.mock("./audio", () => ({
  analyzeAudio: vi.fn(), readTrack: vi.fn(), fetchAudio: vi.fn(), resolveAudioBlob: vi.fn(),
}));
vi.mock("./youtube", async (importOriginal) => ({
  ...await importOriginal<typeof import("./youtube")>(),
  readYouTubeMetadata: vi.fn(),
}));
const song: Track = {
  id: "one", title: "One", artist: "Artist", album: "", genre: "", duration: 12,
  source: "local", format: "WAV", size: 10, favorite: false,
  addedAt: 1, analysis: "pending",
};
let root: Root;
let container: HTMLDivElement;
let library: ReturnType<typeof useLibraryImport>;
let tracks: Track[];
let playlists: Playlist[];
const notify = vi.fn();
const closeModal = vi.fn();
function Harness() {
  const owner = useLibrary(notify);
  const [lists, setPlaylists] = useState<Playlist[]>([]);
  playlists = lists;
  tracks = owner.tracks;
  const fileRef = useRef<HTMLInputElement>(null);
  library = useLibraryImport({ library: owner, setPlaylists, notify, closeModal, fileRef });
  return null;
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(assertPlayableAudio).mockResolvedValue(undefined);
  vi.mocked(readYouTubeMetadata).mockResolvedValue({ title: "Video title", artist: "Video channel", artwork: "https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg" });
  vi.mocked(storage.tracks).mockResolvedValue([]);
  vi.mocked(storage.playlists).mockResolvedValue([]);
  vi.mocked(readTrack).mockResolvedValue(song);
  vi.mocked(storage.addTrack).mockResolvedValue(song);
  vi.mocked(analyzeAudio).mockResolvedValue({ duration: 12, bpm: 100 });
  vi.mocked(storage.completeAnalysis).mockResolvedValue({ ...song, analysis: "done", bpm: 100 });
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root.render(<Harness />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.resetAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("serializes imports while analysis is pending and skips later duplicates", async () => {
  let finish!: (value: { duration: number; bpm: number }) => void;
  vi.mocked(analyzeAudio).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const file = new File(["audio"], "song.wav", { type: "audio/wav" });
  let pending!: Promise<void>;
  await act(async () => { pending = library.importFiles([file]); });
  expect(tracks).toHaveLength(1);
  await act(async () => library.importFiles([file]));
  expect(storage.addTrack).toHaveBeenCalledOnce();
  await act(async () => { finish({ duration: 12, bpm: 100 }); await pending; });
  expect(library.busy).toBe("");
  expect(tracks[0].bpm).toBe(100);
  await act(async () => library.importFiles([file]));
  expect(storage.addTrack).toHaveBeenCalledOnce();
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("중복 1곡"));
});
it("allows retry after a failed save and does not analyze an unsaved track", async () => {
  vi.mocked(storage.addTrack).mockRejectedValueOnce(new Error("quota"));
  const file = new File(["audio"], "song.wav", { type: "audio/wav" });
  await act(async () => library.importFiles([file]));
  expect(tracks).toEqual([]);
  expect(analyzeAudio).not.toHaveBeenCalled();
  expect(library.busy).toBe("");
  await act(async () => library.importFiles([file]));
  expect(tracks).toHaveLength(1);
  expect(analyzeAudio).toHaveBeenCalledOnce();
});
it("restores an interrupted analysis without restarting on a normal rerender", async () => {
  vi.mocked(storage.tracks).mockResolvedValue([song]);
  await act(async () => { root.unmount(); root = createRoot(container); root.render(<Harness />); });
  expect(library.ready).toBe(true);
  expect(tracks[0].analysis).toBe("unavailable");
  const reads = vi.mocked(storage.tracks).mock.calls.length;
  await act(async () => library.setUrlInput("https://example.com/audio.mp3"));
  expect(storage.tracks).toHaveBeenCalledTimes(reads);
});

it("uses the error code when rejecting a non-audio URL with different display text", async () => {
  await act(async () => library.setUrlInput("https://example.com/song"));
  vi.mocked(fetchAudio).mockRejectedValueOnce(new AppError("not-audio", "오디오 주소를 확인하세요."));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(library.urlError).toBe("오디오 주소를 확인하세요.");
  expect(storage.addTrack).not.toHaveBeenCalled();
  expect(library.busy).toBe("");
});
it("keeps direct URL playback available when fetching audio fails", async () => {
  await act(async () => library.setUrlInput("https://example.com/song.mp3"));
  vi.mocked(fetchAudio).mockRejectedValueOnce(new Error("Network error"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(storage.addTrack).toHaveBeenCalledWith(expect.objectContaining({
    source: "url", url: "https://example.com/song.mp3", analysis: "unavailable",
  }));
  expect(closeModal).toHaveBeenCalledOnce();
});

it("normalizes a Dropbox share, reads metadata and analyzes BPM, then skips aliases", async () => {
  const url = "https://dl.dropboxusercontent.com/scl/fi/file-id/%EB%85%B8%EB%9E%98.mp3?rlkey=key";
  const blob = new Blob(["audio"], { type: "audio/mpeg" });
  const metadata: Track = { ...song, source: "url", url, title: "Tagged title", artist: "Artist", album: "Album", genre: "Dance", year: 2016,
    artwork: "data:image/jpeg;base64,YWJj", lyrics: { text: "Lyrics", lines: [] }, lyricsStatus: "found" };
  vi.mocked(fetchAudio).mockResolvedValueOnce(blob);
  vi.mocked(readTrack).mockResolvedValueOnce(metadata);
  vi.mocked(storage.addTrack).mockImplementation(async track => track);
  vi.mocked(storage.completeAnalysis).mockImplementation(async (_id, track) => ({ ...metadata, ...track }));
  await act(async () => library.setUrlInput("https://www.dropbox.com/scl/fi/file-id/노래.mp3?rlkey=key&dl=0&st=tracking"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(fetchAudio).toHaveBeenCalledWith(url);
  expect(readTrack).toHaveBeenCalledWith(blob, "노래.mp3", "url", url);
  expect(storage.addTrack).toHaveBeenCalledWith(metadata);
  expect(analyzeAudio).toHaveBeenCalledWith(blob);
  expect(tracks[0]).toMatchObject({ ...metadata, bpm: 100, bpmSource: "analysis", analysis: "done" });
  await act(async () => library.setUrlInput("https://www.dropbox.com/scl/fi/file-id/노래.mp3?rlkey=key&raw=1"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(storage.addTrack).toHaveBeenCalledOnce();
  expect(library.urlError).toContain("이미");
});

it("rejects Dropbox folders before fetching audio", async () => {
  await act(async () => library.setUrlInput("https://www.dropbox.com/scl/fo/folder-id/folder?dl=0"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(library.urlError).toContain("폴더");
  expect(fetchAudio).not.toHaveBeenCalled();
  expect(storage.addTrack).not.toHaveBeenCalled();
});
it("retains an analysis size-limit explanation based on its code", async () => {
  vi.mocked(analyzeAudio).mockRejectedValueOnce(new AppError("audio-too-large", "파일 용량 제한으로 분석을 생략했어요."));
  await act(async () => library.importFiles([new File(["audio"], "song.wav", { type: "audio/wav" })]));
  expect(storage.completeAnalysis).toHaveBeenCalledWith("one", expect.objectContaining({
    analysis: "unavailable", note: "파일 용량 제한으로 분석을 생략했어요.",
  }));
});

it("imports a YouTube video without fetching or decoding audio, and rejects another URL for the same video", async () => {
  vi.mocked(storage.addTrack).mockImplementation(async (track) => track);
  await act(async () => {
    library.setUrlInput("https://youtu.be/M7lc1UVf-VE?si=shared");
    library.setUrlTitle("My video");
  });
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(tracks[0]).toMatchObject({ source: "youtube", title: "My video", artist: "Video channel", artwork: "https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg", initialInfo: {title: "My video", artist: "Video channel"}, url: "https://www.youtube.com/watch?v=M7lc1UVf-VE" });
  expect(fetchAudio).not.toHaveBeenCalled();
  expect(analyzeAudio).not.toHaveBeenCalled();
  expect(library.urlInput).toBe("");
  await act(async () => library.setUrlInput("https://m.youtube.com/watch?v=M7lc1UVf-VE&t=30"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(storage.addTrack).toHaveBeenCalledOnce();
  expect(library.urlError).toContain("이미");
});
it("rejects YouTube playlists instead of saving them as audio URLs", async () => {
  await act(async () => library.setUrlInput("https://www.youtube.com/playlist?list=PL123"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(library.urlError).toContain("개별 YouTube 영상");
  expect(storage.addTrack).not.toHaveBeenCalled();
  expect(fetchAudio).not.toHaveBeenCalled();
});

it("uses fetched YouTube metadata when no title is entered", async () => {
  vi.mocked(storage.addTrack).mockImplementation(async (track) => track);
  await act(async () => library.setUrlInput("https://youtu.be/M7lc1UVf-VE"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(tracks[0]).toMatchObject({ title: "Video title", artist: "Video channel", initialInfo: { title: "Video title" } });
  expect(readYouTubeMetadata).toHaveBeenCalledWith("M7lc1UVf-VE");
});
it("still saves a YouTube link if metadata is blocked or times out", async () => {
  vi.mocked(readYouTubeMetadata).mockRejectedValueOnce(new Error("Network blocked"));
  vi.mocked(storage.addTrack).mockImplementation(async (track) => track);
  await act(async () => library.setUrlInput("https://youtu.be/M7lc1UVf-VE"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(tracks[0]).toMatchObject({ title: "YouTube · M7lc1UVf-VE", artist: "YouTube", source: "youtube" });
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("영상 정보는 읽지 못했지만"));
  expect(library.busy).toBe("");
});

it("imports portable links in one batch without network requests and skips duplicates", async () => {
  vi.mocked(storage.addTracks).mockImplementation(async tracks => tracks);
  const video = createYouTubeTrack("M7lc1UVf-VE", "Full video");
  const contents = exportLinkTracks([video, video, { ...video, id: "part", title: "Part", youtubeStart: 10, youtubeEnd: 20, duration: 10 }]);
  const file = new File([contents], "links.json", {type: "application/json"});
  await act(async () => library.importLinkFile(file));
  expect(storage.addTracks).toHaveBeenCalledOnce();
  expect(tracks).toHaveLength(2);
  expect(tracks[1]).toMatchObject({ youtubeStart: 10, youtubeEnd: 20 });
  expect(fetchAudio).not.toHaveBeenCalled();
  expect(readYouTubeMetadata).not.toHaveBeenCalled();
  await act(async () => library.importLinkFile(file));
  expect(storage.addTracks).toHaveBeenCalledOnce();
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("중복 3개"));
});
it("keeps existing tracks unchanged and allows retry after a failed portable-link save", async () => {
  vi.mocked(storage.addTracks).mockRejectedValueOnce(new Error("Quota exceeded"));
  const file = new File([exportLinkTracks([createYouTubeTrack("M7lc1UVf-VE", "Video")])], "links.json");
  await act(async () => library.importLinkFile(file));
  expect(tracks).toEqual([]);
  expect(library.busy).toBe("");
  expect(library.urlError).toBe("Quota exceeded");
  vi.mocked(storage.addTracks).mockImplementation(async tracks => tracks);
  await act(async () => library.importLinkFile(file));
  expect(tracks).toHaveLength(1);
});

it("adds only approved shared tracks and keeps shared video ranges distinct", async () => {
  vi.mocked(storage.addTracks).mockImplementation(async tracks => tracks);
  const video = createYouTubeTrack("M7lc1UVf-VE", "Shared video");
  await act(async () => { expect(await library.importSharedLinks([video, { ...video, id: "part", youtubeStart: 10, youtubeEnd: 20, duration: 10 }])).toBe(true); });
  expect(tracks).toHaveLength(2);
  await act(async () => { expect(await library.importSharedLinks([video])).toBe(true); });
  expect(storage.addTracks).toHaveBeenCalledOnce();
  expect(closeModal).not.toHaveBeenCalled();
});

it("adds shared songs without replacing existing songs, playlists or the receiver's appearance", async () => {
  const existing = {...createYouTubeTrack("M7lc1UVf-VE", "My existing title"), favorite: true, playCount: 9};
  const local = {...song, analysis: "done" as const};
  const list = {id: "mine", name: "My playlist", trackIds: [existing.id, local.id]};
  vi.mocked(storage.tracks).mockResolvedValue([existing, local]);
  vi.mocked(storage.playlists).mockResolvedValue([list]);
  vi.mocked(storage.addTracks).mockImplementation(async tracks => tracks);
  vi.stubGlobal("localStorage", {getItem: vi.fn((key: string) => key === "mytunes-theme" ? "mist-blue" : "modern"), setItem: vi.fn(), clear: vi.fn(), removeItem: vi.fn()});
  await act(async () => {root.unmount();root=createRoot(container);root.render(<Harness />);});
  const shared = createYouTubeTrack("aqz-KE-bpKQ", "Shared song");
  await act(async () => {expect(await library.importSharedLinks([shared, {...existing, title: "Sender title"}])).toBe(true);});
  expect(tracks.slice(0, 2)).toEqual([existing, local]);
  expect(tracks[2]).toMatchObject({title: "Shared song", artist: "Video channel", url: shared.url, userEdits: {title: "Shared song"}});
  expect(playlists).toEqual([list]);
  expect(storage.addTracks).toHaveBeenCalledWith([expect.objectContaining({title: "Shared song", artist: "Video channel"})]);
  expect(localStorage.getItem("mytunes-theme")).toBe("mist-blue");
  expect(localStorage.getItem("mytunes-typography")).toBe("modern");
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(localStorage.clear).not.toHaveBeenCalled();
  expect(localStorage.removeItem).not.toHaveBeenCalled();
});

it("runs shared URL songs through source extraction and analysis before applying only user overrides", async () => {
  const url = "https://dl.dropboxusercontent.com/scl/fi/file-id/song.mp3?rlkey=key";
  const source: Track = {...song, source: "url", url, title: "Source title", album: "Source album", year: 2026, artwork: "data:image/png;base64,AQID", lyrics: {text: "Source lyrics", lines: []}, lyricsStatus: "found", initialInfo: {title: "Source title", artist: song.artist, album: "Source album", genre: "", year: 2026, analysis: "pending"}};
  const blob = new Blob(["audio"]);
  vi.mocked(fetchAudio).mockResolvedValueOnce(blob);
  vi.mocked(readTrack).mockResolvedValueOnce(source);
  vi.mocked(storage.addTracks).mockImplementation(async tracks => tracks);
  const shared: Track = {...song, id: "shared", source: "url", url, title: "Placeholder", favorite: true, tags: ["Do not copy"], userEdits: {title: "My title", album: "", year: null, bpm: 120}};
  await act(async () => {expect(await library.importSharedLinks([shared])).toBe(true);});
  expect(fetchAudio).toHaveBeenCalledWith(url);
  expect(analyzeAudio).toHaveBeenCalledWith(blob);
  expect(tracks[0]).toMatchObject({title: "My title", artist: source.artist, album: "", year: undefined, bpm: 120, bpmSource: "manual", artwork: source.artwork, lyrics: source.lyrics, favorite: false, tags: undefined, initialInfo: {title: "Source title", album: "Source album", year: 2026, bpm: 100}});
});

it("saves no partial shared collection if one source is not an audio file, and permits retry", async () => {
  const shared = {...song, source: "url" as const, url: "https://example.com/song.mp3", userEdits: {title: "My title"}};
  vi.mocked(fetchAudio).mockRejectedValueOnce(new AppError("not-audio", "Not audio"));
  await act(async () => {expect(await library.importSharedLinks([shared])).toBe(false);});
  expect(storage.addTracks).not.toHaveBeenCalled();
  expect(tracks).toEqual([]);
  expect(library.busy).toBe("");
  vi.mocked(fetchAudio).mockResolvedValueOnce(new Blob(["audio"]));
  vi.mocked(storage.addTracks).mockImplementation(async tracks => tracks);
  await act(async () => {expect(await library.importSharedLinks([shared])).toBe(true);});
  expect(tracks[0].title).toBe("My title");
});

it("restores and persists a legacy source's segment plan without generating or hiding music", async () => {
  const original = {...createYouTubeTrack("M7lc1UVf-VE", "Original"), duration: 60};
  const child = {...original, id: "child", title: "Part", youtubeStart: 0, youtubeEnd: 10, duration: 10};
  vi.mocked(storage.tracks).mockResolvedValue([original, child]);
  vi.mocked(storage.patchTrack).mockImplementation(async (_id, patch) => ({...original, ...patch}));
  await act(async () => { root.unmount(); root = createRoot(container); root.render(<Harness />); });
  expect(tracks).toHaveLength(2);
  expect(tracks[0].youtubeSegments).toEqual([{title: "Part", start: 0, end: 10}]);
  expect(storage.patchTrack).toHaveBeenCalledWith(original.id, {youtubeSegments: [{title: "Part", start: 0, end: 10}]});
  expect(tracks.every(track => !track.hidden)).toBe(true);
  expect(storage.addTracks).not.toHaveBeenCalled();
});

it("allows the full video alongside an imported segment and uses the same identity for later URL imports", async () => {
  vi.mocked(storage.addTracks).mockImplementation(async tracks => tracks);
  vi.mocked(storage.addTrack).mockImplementation(async track => track);
  const full = createYouTubeTrack("M7lc1UVf-VE", "Full");
  const part = { ...full, id: "part", youtubeStart: 0, youtubeEnd: 10, duration: 10 };
  await act(async () => { await library.importSharedLinks([part]); });
  await act(async () => library.setUrlInput("https://youtu.be/M7lc1UVf-VE"));
  await act(async () => library.importUrl({ preventDefault() {} } as FormEvent));
  expect(tracks).toHaveLength(2);
  await act(async () => { await library.importSharedLinks([full, part]); });
  expect(tracks).toHaveLength(2);
  expect(storage.addTrack).toHaveBeenCalledOnce();
  expect(storage.addTracks).toHaveBeenCalledOnce();
});

function folderPicker(entries: { name: string; file?: File; missing?: boolean; stalled?: boolean }[] = [{ name: "한글.mp3" }]) {
  const directory = {
    kind: "directory" as const, name: "음악", requestPermission: vi.fn().mockResolvedValue("granted"), queryPermission: vi.fn(), getDirectoryHandle: vi.fn(), getFileHandle: vi.fn(), isSameEntry: vi.fn().mockResolvedValue(true),
    async *values() {
      for (const entry of entries) yield {
        kind: "file" as const, name: entry.name, queryPermission: vi.fn().mockResolvedValue("granted"),
        getFile: vi.fn().mockImplementation(async () => {
          if (entry.missing) throw new Error("missing");
          if (entry.stalled) return new Promise<File>(() => {});
          return entry.file ?? new File(["audio"], entry.name, { type: "audio/mpeg" });
        }),
      };
    },
  };
  vi.stubGlobal("showDirectoryPicker", vi.fn().mockResolvedValue(directory));
  vi.mocked(storage.linkedFiles).mockResolvedValue([]);
  vi.mocked(storage.addLinkedTrack).mockImplementation(async track => ({ ...track, blob: undefined }));
  vi.mocked(storage.completeAnalysis).mockImplementation(async (_id, result) => ({ ...tracks[0], ...result }));
  return directory;
}
it("links original files without retaining audio and keeps metadata extraction and analysis", async () => {
  folderPicker();
  vi.mocked(readTrack).mockResolvedValueOnce({ ...song, blob: new Blob(["audio"]), artwork: "cover", lyrics: { text: "가사", lines: [] } });
  await act(async () => library.importFolder());
  expect(storage.addLinkedTrack).toHaveBeenCalledWith(expect.objectContaining({ blob: undefined, localFile: { folderId: expect.any(String), folderName: "음악", path: "한글.mp3" }, artwork: "cover", lyrics: {text: "가사", lines: []} }), expect.objectContaining({id: song.id, fileHandle: expect.objectContaining({name: "한글.mp3"})}));
  expect(storage.addTrack).not.toHaveBeenCalled();
  expect(readTrack).toHaveBeenCalledWith(expect.any(File), "한글.mp3", "local");
  expect(analyzeAudio).toHaveBeenCalledOnce();
  expect(tracks[0].blob).toBeUndefined();
  expect(tracks[0].localFile?.path).toBe("한글.mp3");
});
it("reconnects a selected folder without overwriting edits, favorites, playlists or adding duplicates", async () => {
  const directory = folderPicker();
  const existing: Track = { ...song, title: "Edited title", favorite: true, analysis: "done", localFile: { folderId: "folder", folderName: "음악", path: "한글.mp3" } };
  vi.mocked(storage.tracks).mockResolvedValue([existing]);
  vi.mocked(storage.playlists).mockResolvedValue([{ id: "mine", name: "Mine", trackIds: [song.id] }]);
  vi.mocked(storage.linkedFiles).mockResolvedValue([{ id: song.id, folderId: "folder", directoryHandle: directory, fileHandle: {} as import("./local-files").MusicFileHandle }]);
  await act(async () => { root.unmount(); root = createRoot(container); root.render(<Harness />); });
  await act(async () => library.importFolder());
  expect(storage.reconnectFile).toHaveBeenCalledWith(expect.objectContaining({ id: song.id, folderId: "folder", directoryHandle: directory }));
  expect(tracks).toEqual([existing]);
  expect(playlists[0].trackIds).toEqual([song.id]);
  expect(storage.addLinkedTrack).not.toHaveBeenCalled();
  expect(readTrack).not.toHaveBeenCalled();
});
it("continues past unreadable files and resets the busy state when the folder picker is canceled", async () => {
  folderPicker([{ name: "missing.mp3", missing: true }, { name: "한글.mp3" }]);
  await act(async () => library.importFolder());
  expect(storage.addLinkedTrack).toHaveBeenCalledOnce();
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("1곡은 연결하지 못했어요"));
  vi.mocked((window as unknown as Window & {showDirectoryPicker: () => Promise<unknown>}).showDirectoryPicker).mockRejectedValueOnce(new DOMException("cancel", "AbortError"));
  const notifications = notify.mock.calls.length;
  await act(async () => library.importFolder());
  expect(library.busy).toBe("");
  expect(notify).toHaveBeenCalledTimes(notifications);
});

it("keeps a timed-out M4A playable and continues importing the next song", async () => {
  folderPicker([{name: "문제.m4a"}, {name: "다음.mp3"}]);
  vi.mocked(readTrack).mockResolvedValueOnce({...song, id: "m4a", title: "문제", format: "M4A"})
    .mockResolvedValueOnce({...song, id: "next", title: "다음"});
  vi.mocked(analyzeAudio).mockRejectedValueOnce(new AppError("audio-analysis-timeout", "음원 해독·BPM 분석 시간이 초과되어 자동 분석을 건너뛰었어요."))
    .mockResolvedValueOnce({duration: 15, bpm: 110});
  vi.mocked(storage.completeAnalysis).mockImplementation(async (id, result) => ({...tracks.find(track => track.id === id)!, ...result}));
  await act(async () => library.importFolder());
  expect(tracks).toHaveLength(2);
  expect(tracks[0]).toMatchObject({id: "m4a", source: "local", analysis: "unavailable", note: expect.stringContaining("시간이 초과"), localFile: {path: "문제.m4a"}});
  expect(tracks[1]).toMatchObject({id: "next", analysis: "done", bpm: 110});
  expect(library.busy).toBe("");
});
it("skips an unresponsive original file read and continues with the next file", async () => {
  vi.useFakeTimers();
  folderPicker([{name: "offline.m4a", stalled: true}, {name: "다음.mp3"}]);
  await act(async () => {
    const pending = library.importFolder();
    await vi.advanceTimersByTimeAsync(15000);
    await pending;
  });
  expect(storage.addLinkedTrack).toHaveBeenCalledOnce();
  expect(tracks[0].localFile?.path).toBe("다음.mp3");
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("1곡은 연결하지 못했어요"));
  expect(library.busy).toBe("");
});

it("skips an unsupported local file before storage or BPM analysis and imports the next one", async () => {
  vi.mocked(readTrack).mockRejectedValueOnce(new AppError("unsupported-audio", "Unsupported codec"));
  await act(async () => library.importFiles([new File(["bad"], "bad.mp4"), new File(["good"], "good.mp3")]));
  expect(storage.addTrack).toHaveBeenCalledOnce();
  expect(analyzeAudio).toHaveBeenCalledOnce();
  expect(tracks).toHaveLength(1);
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("재생 불가 또는 확인 실패 1곡 제외: bad.mp4"));
  expect(library.busy).toBe("");
});
it("does not create a folder reference for unsupported media and continues with the next file", async () => {
  folderPicker([{name: "bad.mp4"}, {name: "good.mp3"}]);
  vi.mocked(readTrack).mockRejectedValueOnce(new AppError("unsupported-audio", "No audio"));
  await act(async () => library.importFolder());
  expect(storage.addLinkedTrack).toHaveBeenCalledOnce();
  expect(tracks[0].localFile?.path).toBe("good.mp3");
  expect(analyzeAudio).toHaveBeenCalledOnce();
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("1곡 제외: bad.mp4"));
});
it("never turns an unsupported direct music link into a saved fallback link", async () => {
  vi.mocked(fetchAudio).mockResolvedValueOnce(new Blob(["bad"]));
  vi.mocked(readTrack).mockRejectedValueOnce(new AppError("unsupported-audio", "Unsupported codec"));
  await act(async () => library.setUrlInput("https://example.com/bad.mp4"));
  await act(async () => library.importUrl({preventDefault() {}} as FormEvent));
  expect(library.urlError).toBe("Unsupported codec");
  expect(storage.addTrack).not.toHaveBeenCalled();
});
it("rejects an unplayable CORS-blocked link rather than saving an unverified fallback", async () => {
  vi.mocked(fetchAudio).mockRejectedValueOnce(new Error("CORS"));
  vi.mocked(assertPlayableAudio).mockRejectedValueOnce(new AppError("unsupported-audio", "Unsupported codec"));
  await act(async () => library.setUrlInput("https://example.com/bad.mp4"));
  await act(async () => library.importUrl({preventDefault() {}} as FormEvent));
  expect(assertPlayableAudio).toHaveBeenCalledWith("https://example.com/bad.mp4");
  expect(storage.addTrack).not.toHaveBeenCalled();
});
it("validates imported JSON links before committing any of them", async () => {
  const urlTrack = {...song, source: "url" as const, url: "https://example.com/bad.mp4"};
  vi.mocked(assertPlayableAudio).mockRejectedValueOnce(new AppError("unsupported-audio", "Unsupported codec"));
  await act(async () => library.importLinkFile(new File([exportLinkTracks([createYouTubeTrack("M7lc1UVf-VE", "Video"), urlTrack])], "links.json")));
  expect(storage.addTracks).not.toHaveBeenCalled();
  expect(tracks).toEqual([]);
  expect(library.urlError).toContain("Unsupported codec");
});

it("stops on a file-reference save failure after 50 songs and reports its real cause", async () => {
  folderPicker(Array.from({length: 80}, (_, index) => ({name: `song-${index}.mp3`})));
  vi.mocked(readTrack).mockImplementation(async (_blob, name) => ({...song, id: name, title: name}));
  vi.mocked(storage.completeAnalysis).mockImplementation(async (id, result) => ({...tracks.find(track => track.id === id)!, ...result}));
  let saves = 0;
  vi.mocked(storage.addLinkedTrack).mockImplementation(async track => {
    if (++saves === 51) throw new DOMException("handle serialization failed", "DataCloneError");
    return track;
  });
  await act(async () => library.importFolder());
  expect(tracks).toHaveLength(50);
  expect(storage.addLinkedTrack).toHaveBeenCalledTimes(51);
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("DataCloneError"));
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("이미 연결한 곡은 유지"));
  expect(notify).not.toHaveBeenLastCalledWith(expect.stringContaining("공간이 부족"));
  expect(library.busy).toBe("");
});
