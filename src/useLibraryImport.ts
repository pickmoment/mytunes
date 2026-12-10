import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, FormEvent, RefObject, SetStateAction } from "react";
import type { Playlist, Track } from "./types";
import { analyzeAudio, fetchAudio, readTrack, resolveAudioBlob } from "./audio";
import { isAudioFile } from "./library";
import { clearInvalidBpm, needsBpmRepair } from "./bpm-policy";
import { storage } from "./storage";
import { AppError } from "./app-errors";
import { createYouTubeTrack, isYouTubeHost, readYouTubeMetadata, youtubeVideoId } from "./youtube";
import { isLinkTrack, linkIdentity, uniqueLinkTracks } from "./link-tracks";
import { restoreYouTubeSegmentPlans } from "./youtube-segments";
import type { Library } from "./useLibrary";
import { dropboxFile, isDropboxHost, normalizeDropboxUrl } from "./dropbox";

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
  const finishAnalysis = useCallback(async (track: Track, blob: Blob) => {
    let analyzed = { ...clearInvalidBpm(track) };
    try {
      if (!analyzed.bpm) {
        const info = await analyzeAudio(blob);
        analyzed = {
          ...analyzed,
          duration: info.duration,
          bpm: info.bpm,
          bpmSource: info.bpm ? "analysis" : undefined,
          note:
            analyzed.bpmRepairPending && info.bpm
              ? "비정상 BPM 태그 대신 음악 파일을 직접 분석한 추정값입니다."
              : analyzed.note,
        };
      }
      analyzed.analysis = "done";
      if (!analyzed.bpm)
        analyzed.note =
          "일정한 비트를 찾지 못했습니다. BPM을 직접 입력할 수 있어요.";
    } catch (e) {
      analyzed.analysis = "unavailable";
      analyzed.note =
        e instanceof AppError && e.code === "audio-too-large"
          ? e.message
          : "브라우저에서 분석할 수 없는 형식입니다. 재생과 BPM 직접 입력을 시도해 보세요.";
    }
    await persistTrack(storage.completeAnalysis(track.id, analyzed));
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
    try {
      for (let i = 0; i < supported.length; i++) {
        const file = supported[i];
        setBusy(`${i + 1}/${supported.length} · ${file.name} 분석 중`);
        const track = await readTrack(file, file.name, "local");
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
          await finishAnalysis(track, file);
        } else {
          failed++;
        }
      }
      notify(
        `${added}곡을 추가했어요.${duplicates ? ` 중복 ${duplicates}곡은 건너뛰었어요.` : ""}${files.length > supported.length ? " 음악이 아닌 파일은 제외했어요." : ""}${failed ? ` ${failed}곡 저장 실패: 브라우저 저장 공간과 권한을 확인해 주세요.` : ""}`,
      );
    } finally {
      busyRef.current = false;
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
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
    let name = "링크 음악";
    try {
      name = decodeURIComponent(
        url.pathname.split("/").filter(Boolean).pop() || name,
      );
    } catch {
      /* Keep the encoded name. */
    }
    try {
      if (videoId) {
        setBusy("YouTube 영상 정보를 가져오고 있어요");
        const metadata = await readYouTubeMetadata(videoId).catch(() => undefined);
        const track = createYouTubeTrack(videoId, urlTitle, metadata);
        if (await addTrack(track)) {
          closeModal();
          setUrlInput("");
          setUrlTitle("");
          notify(metadata
            ? "YouTube 제목·채널명·썸네일을 가져와 추가했어요."
            : "YouTube 링크를 추가했어요. 영상 정보는 읽지 못했지만, 곡 정보에서 다시 가져올 수 있어요.");
        }
        return;
      }
      let blob: Blob | undefined;
      let track: Track;
      try {
        blob = await fetchAudio(url.href);
        track = await readTrack(blob, name, "url", url.href);
      } catch (error) {
        if (error instanceof AppError && error.code === "not-audio") {
          setUrlError(error.message);
          return;
        }
        track = {
          id: crypto.randomUUID(),
          title: urlTitle.trim() || name.replace(/\.[^.]+$/, ""),
          artist: "알 수 없는 아티스트",
          album: "",
          genre: "",
          duration: 0,
          source: "url",
          url: url.href,
          format: "LINK",
          size: 0,
          favorite: false,
          addedAt: Date.now(),
          analysis: "unavailable",
          note: "CORS 정책 또는 서버 응답으로 태그와 BPM을 읽지 못했습니다. 직접 재생을 시도하거나 정보를 편집해 주세요.",
        };
      }
      if (urlTitle.trim()) track.title = urlTitle.trim();
      if (await addTrack(track)) {
        closeModal();
        setUrlInput("");
        setUrlTitle("");
        if (blob) {
          setBusy("음악의 BPM을 분석하고 있어요");
          await finishAnalysis(track, blob);
        }
        notify(
          blob
            ? "음악 링크를 추가했어요."
            : "링크를 저장했어요. 서버 정책에 따라 재생이 제한될 수 있어요.",
        );
      }
    } finally {
      setBusy("");
      busyRef.current = false;
    }
  }
  async function saveImportedLinks(imported: Track[]) {
    const candidates = uniqueLinkTracks(imported, tracksRef.current);
    const saved = candidates.length ? await storage.addTracks(candidates) : [];
    replaceTracks([...tracksRef.current, ...saved]);
    notify(`${saved.length}개 링크를 가져왔어요.${imported.length > saved.length ? ` 중복 ${imported.length - saved.length}개는 건너뛰었어요.` : ""}`);
  }
  async function importSharedLinks(tracks: Track[]) {
    if (busyRef.current || !ready) return false;
    busyRef.current = true; setBusy("공유받은 음악을 추가하고 있어요");
    try { await saveImportedLinks(tracks); return true; }
    catch { notify("공유 음악을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요."); return false; }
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
    importUrl,
    importLinkFile,
    importSharedLinks,
  };
}
