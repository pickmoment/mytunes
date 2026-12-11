import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, FormEvent, RefObject, SetStateAction } from "react";
import type { Playlist, Track } from "./types";
import { readTrack, resolveAudioBlob } from "./audio";
import { isAudioFile } from "./library";
import { clearInvalidBpm, needsBpmRepair } from "./bpm-policy";
import { storage } from "./storage";
import { isYouTubeHost, youtubeVideoId } from "./youtube";
import { isLinkTrack, linkIdentity, uniqueLinkTracks } from "./link-tracks";
import { restoreYouTubeSegmentPlans, validateYouTubeSegments } from "./youtube-segments";
import type { Library } from "./useLibrary";
import { dropboxFile, isDropboxHost, normalizeDropboxUrl } from "./dropbox";
import { analyzeLinkTrack, readMusicLink } from "./read-music-link";
import { applyUserEdits } from "./user-track-edits";
import { validateMarkers } from "./markers";
import { folderAudioFiles, pickMusicFolder } from "./local-files";
import { withTimeout } from "./task-timeout";
import { storageErrorMessage } from "./storage-errors";
import { AppError } from "./app-errors";
import { assertPlayableAudio, isAudioValidationError } from "./audio-support";

interface LibraryImportOptions {
  library: Library;
  setPlaylists: Dispatch<SetStateAction<Playlist[]>>;
  notify: (message: string) => void;
  closeModal: () => void;
  fileRef: RefObject<HTMLInputElement | null>;
}

export function useLibraryImport({
  library,
  setPlaylists,
  notify,
  closeModal,
  fileRef,
}: LibraryImportOptions) {
  const { tracksRef, replaceTracks, persistTrack, addTrack } = library;
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("");
  const busyRef = useRef(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [urlError, setUrlError] = useState("");
  const finishAnalysis = useCallback(async (track: Track, blob: Blob, onError?: (error: unknown) => void) => {
    const analyzed = await analyzeLinkTrack(track, blob);
    await persistTrack(storage.completeAnalysis(track.id, analyzed), false, onError);
    return analyzed;
  }, [persistTrack]);

  async function importFiles(files: File[]) {
    if (busyRef.current) {
      notify("현재 추가 작업이 끝날 때까지 잠시 기다려 주세요.");
      return;
    }
    const supported = files.filter(isAudioFile);
    if (!supported.length) {
      notify("MP3, FLAC, WAV, M4A, OGG 등의 음악 파일을 선택해 주세요.");
      return;
    }
    busyRef.current = true;
    closeModal();
    let added = 0,
      duplicates = 0,
      failed = 0;
    const excluded: string[] = [];
    try {
      for (let i = 0; i < supported.length; i++) {
        const file = supported[i];
        setBusy(`${i + 1}/${supported.length} · ${file.name} · 재생 확인·곡 정보 읽는 중`);
        let track: Track;
        try { track = await readTrack(file, file.name, "local"); }
        catch (error) {
          if (isAudioValidationError(error)) excluded.push(file.name);
          else failed++;
          continue;
        }
        if (
          tracksRef.current.some(
            (t) =>
              t.source === "local" &&
              t.size === track.size &&
              t.title === track.title &&
              t.artist === track.artist,
          )
        ) {
          duplicates++;
          continue;
        }
        if (await addTrack(track)) {
          added++;
          setBusy(`${i + 1}/${supported.length} · ${file.name} · BPM 분석 중`);
          await finishAnalysis(track, file);
        } else {
          failed++;
        }
      }
      notify(
        `${added}곡을 추가했어요.${duplicates ? ` 중복 ${duplicates}곡은 건너뛰었어요.` : ""}${files.length > supported.length ? " 음악이 아닌 파일은 제외했어요." : ""}${excluded.length ? ` 재생 불가 또는 확인 실패 ${excluded.length}곡 제외: ${excluded.slice(0, 3).join(", ")}${excluded.length > 3 ? " 외" : ""}.` : ""}${failed ? ` ${failed}곡 저장 실패: 브라우저 저장 공간과 권한을 확인해 주세요.` : ""}`,
      );
    } finally {
      busyRef.current = false;
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  async function importFolder() {
    if (busyRef.current || !ready) return;
    busyRef.current = true;
    setBusy("음악 폴더를 선택해 주세요");
    let added = 0, duplicates = 0, reconnected = 0, failed = 0, scanned = 0, analysisSkipped = 0;
    const excluded: string[] = [];
    let saveFailure = "";
    try {
      const directory = await pickMusicFolder();
      closeModal();
      setBusy("음악 폴더를 확인하고 있어요");
      const linked = await storage.linkedFiles();
      let folderId: string | undefined;
      const checked = new Set<string>();
      for (const entry of linked) {
        if (checked.has(entry.folderId)) continue;
        checked.add(entry.folderId);
        try {
          if (await directory.isSameEntry(entry.directoryHandle)) { folderId = entry.folderId; break; }
        } catch { /* An inaccessible old folder must not prevent a new connection. */ }
      }
      folderId ??= crypto.randomUUID();
      for await (const { handle, path } of folderAudioFiles(directory)) {
        setBusy(`${++scanned} · ${path} · 파일 읽는 중`);
        try {
          const existing = tracksRef.current.find(t => t.localFile?.folderId === folderId && t.localFile.path === path);
          if (existing) {
            try { await storage.reconnectFile({ id: existing.id, folderId, directoryHandle: directory, fileHandle: handle }); }
            catch (error) { failed++; saveFailure = storageErrorMessage(error); break; }
            reconnected++;
            continue;
          }
          const file = await withTimeout(() => handle.getFile(), 15000,
            new AppError("file-read-timeout", "원본 파일 읽기 시간이 초과되었습니다."));
          setBusy(`${scanned} · ${path} · 재생 확인·곡 정보 읽는 중`);
          const metadata = await readTrack(file, file.name, "local");
          if (tracksRef.current.some(t => t.source === "local" && t.size === metadata.size && t.title === metadata.title && t.artist === metadata.artist)) {
            duplicates++;
            continue;
          }
          const track: Track = { ...metadata, blob: undefined, localFile: { folderId, folderName: directory.name, path } };
          const saved = await persistTrack(storage.addLinkedTrack(track, {
            id: track.id, folderId, directoryHandle: directory, fileHandle: handle,
          }), true, error => { saveFailure = storageErrorMessage(error); });
          if (saved) {
            added++;
            setBusy(`${scanned} · ${path} · BPM 분석 중`);
            const analyzed = await finishAnalysis(track, file, error => { saveFailure = storageErrorMessage(error); });
            if (analyzed.analysis === "unavailable" || saveFailure) analysisSkipped++;
            if (saveFailure) break;
          } else { failed++; if (saveFailure) break; }
        } catch (error) {
          if (isAudioValidationError(error)) excluded.push(path);
          else failed++;
        }
      }
      notify(!scanned ? "이 폴더에서 지원하는 음악 파일을 찾지 못했어요." :
        `${added}곡을 원본 파일에 연결했어요.${reconnected ? ` 기존 ${reconnected}곡을 다시 연결했어요.` : ""}${duplicates ? ` 중복 ${duplicates}곡은 건너뛰었어요.` : ""}${excluded.length ? ` 재생 불가 또는 확인 실패 ${excluded.length}곡 제외: ${excluded.slice(0, 3).join(", ")}${excluded.length > 3 ? " 외" : ""}.` : ""}${analysisSkipped ? ` ${analysisSkipped}곡은 자동 분석을 마치지 못했어요. 음악 디테일에서 확인해 주세요.` : ""}${failed ? ` ${failed}곡은 연결하지 못했어요.` : ""}${saveFailure ? ` 추가를 중단했어요. ${saveFailure} 이미 연결한 곡은 유지됩니다.` : ""}`);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        notify(error instanceof Error ? error.message : "폴더에 접근하지 못했어요. 다시 선택해 주세요.");
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  }
  async function importUrl(e: FormEvent) {
    e.preventDefault();
    if (busyRef.current) return;
    let url: URL;
    try {
      url = new URL(urlInput.trim());
      if (!["https:", "http:"].includes(url.protocol)) throw new Error();
    } catch {
      setUrlError(
        "http:// 또는 https://로 시작하는 음악 파일 주소를 입력해 주세요.",
      );
      return;
    }
    if (isDropboxHost(url.hostname) && !dropboxFile(url)) {
      setUrlError("Dropbox의 개별 음악 파일 공유 링크를 입력해 주세요. 폴더 링크는 지원하지 않아요.");
      return;
    }
    url = new URL(normalizeDropboxUrl(url.href));
    const videoId = youtubeVideoId(url.href);
    if (isYouTubeHost(url.hostname) && !videoId) {
      setUrlError("개별 YouTube 영상 주소를 입력해 주세요. 재생목록·채널 주소는 지원하지 않아요.");
      return;
    }
    const identity = linkIdentity({ source: videoId ? "youtube" : "url", url: url.href });
    if (tracksRef.current.some((track) => isLinkTrack(track) && linkIdentity(track) === identity)) {
      setUrlError("이미 라이브러리에 추가한 링크입니다.");
      return;
    }
    if (/(^|\.)(spotify\.com|soundcloud\.com)$/.test(url.hostname)) {
      setUrlError("YouTube 영상 또는 MP3, WAV 등의 직접 음악 파일 주소가 필요해요.");
      return;
    }
    busyRef.current = true;
    setBusy("음악 링크를 확인하고 있어요");
    setUrlError("");
    try {
      const {track, blob, metadataLoaded} = await readMusicLink(url.href, urlTitle);
      if (await addTrack(track)) {
        closeModal(); setUrlInput(""); setUrlTitle("");
        if (blob) { setBusy("음악의 BPM을 분석하고 있어요"); await finishAnalysis(track, blob); }
        notify(videoId ? metadataLoaded
          ? "YouTube 제목·채널명·썸네일을 가져와 추가했어요."
          : "YouTube 링크를 추가했어요. 영상 정보는 읽지 못했지만, 곡 정보에서 다시 가져올 수 있어요."
          : blob ? "음악 링크를 추가했어요." : "링크를 저장했어요. 서버 정책에 따라 재생이 제한될 수 있어요.");
      }
    } catch (error) {
      setUrlError(error instanceof Error ? error.message : "음악 링크를 확인하지 못했어요.");
    } finally {
      setBusy("");
      busyRef.current = false;
    }
  }
  async function saveImportedLinks(imported: Track[]) {
    const candidates = uniqueLinkTracks(imported, tracksRef.current);
    for (let i = 0; i < candidates.length; i++) {
      const track = candidates[i];
      if (track.source === "url" && track.url) {
        setBusy(`${i + 1}/${candidates.length} · ${track.title} · 재생 확인 중`);
        try { await assertPlayableAudio(track.url); }
        catch (error) { throw new Error(`${track.title}: ${error instanceof Error ? error.message : "재생을 확인하지 못했어요."}`); }
      }
    }
    const saved = candidates.length ? await storage.addTracks(candidates) : [];
    replaceTracks([...tracksRef.current, ...saved]);
    notify(`${saved.length}개 링크를 가져왔어요.${imported.length > saved.length ? ` 중복 ${imported.length - saved.length}개는 건너뛰었어요.` : ""}`);
  }
  async function importSharedLinks(tracks: Track[]) {
    if (busyRef.current || !ready) return false;
    busyRef.current = true; setBusy("공유받은 음악을 추가하고 있어요");
    try {
      const candidates = uniqueLinkTracks(tracks, tracksRef.current);
      const prepared: Track[] = [];
      for (let i = 0; i < candidates.length; i++) {
        const shared = candidates[i];
        setBusy(`${i + 1}/${candidates.length} · 원본 음악 정보를 가져오고 있어요`);
        const result = await readMusicLink(shared.url!);
        let fresh = result.blob ? await analyzeLinkTrack(result.track, result.blob) : result.track;
        fresh = applyUserEdits(fresh, shared.userEdits ?? {});
        const combined = {...fresh, youtubeStart: shared.youtubeStart, youtubeEnd: shared.youtubeEnd,
          duration: shared.youtubeStart !== undefined ? shared.youtubeEnd! - shared.youtubeStart : fresh.duration,
          markers: shared.markers, youtubeSegments: shared.youtubeSegments, tags: undefined, favorite: false};
        if (combined.markers) combined.markers = validateMarkers(combined, combined.markers);
        if (combined.youtubeSegments) combined.youtubeSegments = validateYouTubeSegments(combined, combined.youtubeSegments, true);
        prepared.push(combined);
      }
      const saved = prepared.length ? await storage.addTracks(prepared) : [];
      replaceTracks([...tracksRef.current, ...saved]);
      notify(`${saved.length}개 링크의 정보를 읽어 추가했어요.${tracks.length > saved.length ? ` 중복 ${tracks.length - saved.length}개는 건너뛰었어요.` : ""}`);
      return true;
    }
    catch (error) { notify(error instanceof Error ? error.message : "공유 음악을 저장하지 못했어요. 링크와 브라우저 저장 공간을 확인해 주세요."); return false; }
    finally { setBusy(""); busyRef.current = false; }
  }
  async function importLinkFile(file: File) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy("링크 목록을 가져오고 있어요");
    setUrlError("");
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("20MB 이하의 링크 목록 파일을 선택해 주세요.");
      const { importLinkTracks } = await import("./link-transfer");
      const imported = importLinkTracks(await file.text());
      await saveImportedLinks(imported);
      closeModal();
    } catch (error) {
      setUrlError(error instanceof Error ? error.message : "링크 목록을 가져오지 못했어요.");
    } finally {
      setBusy("");
      busyRef.current = false;
    }
  }
  useEffect(() => {
    let cancelled = false;
    async function restoreLibrary() {
      try {
        const [saved, lists] = await Promise.all([
          storage.tracks(),
          storage.playlists(),
        ]);
        if (cancelled) return;
        const repairs = saved.filter(needsBpmRepair).map(clearInvalidBpm);
        const restored: Track[] = restoreYouTubeSegmentPlans(saved.map((t) =>
          needsBpmRepair(t)
            ? clearInvalidBpm(t)
            : t.analysis === "pending"
              ? {
                ...t,
                analysis: "unavailable",
                note: "중단된 분석입니다. 트랙 정보에서 BPM을 입력할 수 있어요.",
              }
              : t,
        ));
        replaceTracks(restored);
        const originals = new Map(saved.map(track => [track.id, track]));
        for (const track of restored) {
          if (track.youtubeSegments && originals.get(track.id)?.youtubeSegments === undefined)
            void persistTrack(storage.patchTrack(track.id, { youtubeSegments: track.youtubeSegments }));
        }
        setPlaylists(lists);
        setReady(true);
        if (!repairs.length) return;
        busyRef.current = true;
        for (let i = 0; i < repairs.length; i++) {
          if (cancelled) return;
          const track = tracksRef.current.find((t) => t.id === repairs[i].id);
          if (!track) continue;
          setBusy(
            `${i + 1}/${repairs.length} · ${track.title} BPM 다시 분석 중`,
          );
          // Persist the cleared value even if fetching or decoding later fails.
          await storage.repairBpm(track.id);
          try {
            const blob = await resolveAudioBlob(track);
            if (!blob) throw new Error("음악 파일을 찾지 못했습니다.");
            await finishAnalysis(track, blob);
          } catch {
            const latest = tracksRef.current.find((t) => t.id === track.id);
            if (latest)
              await persistTrack(
                storage.patchTrack(latest.id, {
                  analysis: "unavailable",
                  bpmRepairPending: false,
                  note: "비정상 BPM 값을 제외했습니다. 음악에 접근할 수 없어 분석하지 못했어요. 파일을 다시 추가하거나 BPM을 직접 입력해 주세요.",
                }),
              );
          }
        }
        if (!cancelled)
          notify(
            `비정상 BPM ${repairs.length}곡을 다시 확인했어요. 분석하지 못한 곡은 미확인으로 표시합니다.`,
          );
      } catch {
        if (!cancelled)
          notify(
            "로컬 저장소를 열지 못했습니다. 브라우저의 저장소 권한을 확인하고 새로고침해 주세요.",
          );
      } finally {
        if (!cancelled) {
          setReady(true);
          busyRef.current = false;
          setBusy("");
        }
      }
    }
    void restoreLibrary();
    navigator.storage?.persist?.().catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [notify, tracksRef, replaceTracks, setPlaylists, finishAnalysis, persistTrack]);
  return {
    ready,
    busy,
    urlInput,
    setUrlInput,
    urlTitle,
    setUrlTitle,
    urlError,
    setUrlError,
    importFiles,
    importFolder,
    importUrl,
    importLinkFile,
    importSharedLinks,
  };
}
