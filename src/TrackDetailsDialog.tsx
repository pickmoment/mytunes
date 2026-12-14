import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  ListPlus,
  LoaderCircle,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { InitialTrackInfo, Track } from "./types";
import type { TrackDetailsPatch } from "./track-updates";
import { readInitialTrackInfo } from "./audio";
import { readYouTubeMetadata, youtubeVideoId } from "./youtube";
import type { YouTubeMetadata } from "./youtube";
import { captureTrackInfo, restoreTrackInfo } from "./track-info";
import { formatTime, getPlayCount } from "./library";
import { normalizeTags } from "./tags";
import { Cover, Dialog } from "./ui";
import TagInput from "./TagInput";
import TrackAnnotations from "./TrackAnnotations";
import TrackMarkersEditor, { MarkerTextImportDialog, markerRowsFor, markersFromRows } from "./TrackMarkersEditor";
import YouTubeSegmentsEditor, { segmentRowsFor, segmentsFromRows } from "./YouTubeSegmentsEditor";
import { validateMarkers } from "./markers";
import { validateYouTubeSegments } from "./youtube-segments";

interface TrackDetailsDialogProps {
  inactive?: boolean;
  getPosition?: () => number | null;
  onSeekMarker?: (time: number) => void;
  onCreateSegments?: (track: Track) => Promise<boolean>;
  onSetHidden?: (id: string, hidden: boolean) => Promise<boolean>;
  track: Track;
  tagSuggestions: string[];
  lyricsLoading: boolean;
  historySaving: boolean;
  close: () => void;
  notify: (message: string) => void;
  onSave: (id: string, patch: TrackDetailsPatch) => Promise<boolean>;
  onCheckLyrics: (track: Track) => Promise<void>;
  onResetPlayCount: (id: string) => Promise<void>;
  onAddToPlaylist: (id: string) => void;
  onRemove: (track: Track) => Promise<void>;
}

// Mount one dialog per edit session. Resetting the draft never writes to storage.
export default function TrackDetailsDialog({
  track,
  inactive,
  tagSuggestions,
  lyricsLoading,
  historySaving,
  close,
  notify,
  onSave,
  onCheckLyrics,
  onResetPlayCount,
  onAddToPlaylist,
  onRemove,
  onCreateSegments,
  onSetHidden,
  getPosition,
  onSeekMarker,
}: TrackDetailsDialogProps) {
  const [draft, setDraft] = useState(track);
  const sourceUrl = draft.url;
  const [initialRows] = useState(() => ({ markers: markerRowsFor(track), segments: segmentRowsFor(track) }));
  const [markerRows, setMarkerRows] = useState(initialRows.markers);
  const [markerImportOpen, setMarkerImportOpen] = useState(false);
  const markerImportTrigger = useRef<HTMLButtonElement>(null);
  const closeMarkerImport = useCallback(() => setMarkerImportOpen(false), []);
  const [segmentRows, setSegmentRows] = useState(initialRows.segments);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const pendingSave = useRef(false);
  const [resetting, setResetting] = useState(false);
  const [hiding, setHiding] = useState(false);
  const [youtubeMetadata, setYoutubeMetadata] = useState<YouTubeMetadata>();
  const form = useRef<HTMLFormElement>(null);
  const [resetInfo, setResetInfo] = useState<InitialTrackInfo | null>(null);
  const [editRevision, setEditRevision] = useState(0);
  const active = useRef(true);
  const editTrack = resetInfo?.duration === undefined ? track : { ...track, duration: resetInfo.duration };
  const markerDraft = JSON.stringify(markerRows) !== JSON.stringify(initialRows.markers) ? markersFromRows(markerRows) : undefined;
  const segmentDraft = JSON.stringify(segmentRows) !== JSON.stringify(initialRows.segments) ? segmentsFromRows(segmentRows) : undefined;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!markerImportOpen && !inactive && markerImportTrigger.current) {
      markerImportTrigger.current.focus();
      markerImportTrigger.current = null;
    }
  }, [markerImportOpen, inactive]);
  return (
    <>
    <Dialog title="음악의 디테일" close={close} inactive={inactive || markerImportOpen} className="track-details">
      <form
        ref={form}
        onSubmit={async (e) => {
          e.preventDefault();
          if (pendingSave.current || resetting) return;
          setSaveError("");
          const data = new FormData(e.currentTarget);
          const bpmString = String(data.get("bpm")).trim();
          const yearString = String(data.get("year")).trim();
          const bpm = bpmString ? Number(bpmString) : undefined;
          const baseline = resetInfo;
          const bpmChanged = bpm !== draft.bpm;
          const updated: TrackDetailsPatch = {
            ...(baseline
              ? {
                  ...baseline,
                  initialInfo: baseline,
                  bpmRepairPending: false,
                }
              : {}),
            ...(youtubeMetadata ? {
              artwork: youtubeMetadata.artwork ?? draft.artwork,
              initialInfo: {
                ...(baseline ?? draft.initialInfo ?? captureTrackInfo(draft)),
                title: youtubeMetadata.title,
                artist: youtubeMetadata.artist,
              },
            } : {}),
            title: String(data.get("title")).trim(),
            artist:
              String(data.get("artist")).trim() || "알 수 없는 아티스트",
            album: String(data.get("album")).trim(),
            genre: String(data.get("genre")).trim(),
            tags: normalizeTags(String(data.get("tags") ?? "")),
            year: yearString ? Number(yearString) : undefined,
            ...(bpmChanged
              ? {
                  bpm,
                  bpmSource: bpm ? ("manual" as const) : undefined,
                  bpmRepairPending: false,
                }
              : {}),
          };
          try {
            const source = { ...track, duration: updated.duration ?? track.duration };
            if (markerDraft) updated.markers = validateMarkers(source, markerDraft);
            if (segmentDraft) updated.youtubeSegments = validateYouTubeSegments(source, segmentDraft, true);
            pendingSave.current = true;
            setSaving(true);
            const saved = await onSave(draft.id, updated);
            if (!active.current) return;
            if (saved) {
              close();
              notify("음악 디테일을 저장했어요.");
            } else {
              setSaveError("저장하지 못했어요. 다시 시도해 주세요.");
            }
          } catch (error) {
            if (active.current) setSaveError(error instanceof Error ? error.message : "저장하지 못했어요. 다시 시도해 주세요.");
          } finally {
            pendingSave.current = false;
            if (active.current) setSaving(false);
          }
        }}
      >
        <div className="edit-track-summary">
          <Cover track={draft} />
          <div>
            <strong>{draft.title}</strong>
            <span>
              {draft.source === "youtube" ? "YouTube" : draft.source === "url"
                ? "음악 링크"
                : draft.source === "demo"
                  ? "데모 음악"
                  : draft.localFile ? "연결된 파일" : "로컬 파일"}{" "}
              {draft.source !== "youtube" && ` · ${draft.format}`} · {formatTime(draft.duration)} ·{" "}
              {getPlayCount(track)}회 재생
            </span>
            {draft.size > 0 && (
              <small>{(draft.size / 1024 / 1024).toFixed(1)} MB{draft.localFile ? " · 원본에서 직접 재생" : ""}</small>
            )}
          </div>
        </div>
        {draft.localFile && <p className="edit-hint">연결 위치: {draft.localFile.folderName}/{draft.localFile.path}</p>}
        <div className="lyrics-detail-status">
          <TrackAnnotations
            track={resetInfo ? draft : track}
            loading={lyricsLoading}
            onCheck={() => void onCheckLyrics(track)}
          />
        </div>
        <fieldset className="form-grid" key={editRevision} disabled={saving}>
          <label className="form-label detail-title">
            곡 제목
            <input
              name="title"
              defaultValue={draft.title}
              required
              maxLength={300}
            />
          </label>
          <label className="form-label detail-half">
            아티스트
            <input
              name="artist"
              defaultValue={draft.artist}
              maxLength={300}
            />
          </label>
          <label className="form-label detail-half">
            앨범
            <input
              name="album"
              defaultValue={draft.album}
              maxLength={300}
            />
          </label>
          <label className="form-label">
            장르
            <input
              name="genre"
              defaultValue={draft.genre}
              maxLength={100}
            />
          </label>
          <label className="form-label">
            BPM{" "}
            <span>
              {draft.bpmSource === "analysis"
                ? "자동 추정"
                : draft.bpmSource === "tag"
                  ? "파일 태그"
                  : "직접 입력"}
            </span>
            <input
              type="number"
              name="bpm"
              defaultValue={draft.bpm || ""}
              min="1"
              max="999"
              step="1"
              placeholder="미확인"
            />
          </label>
          <label className="form-label">
            발매 연도
            <input
              type="number"
              name="year"
              defaultValue={draft.year || ""}
              min="1000"
              max="2999"
              step="1"
              placeholder="미확인"
            />
          </label>
          <div className="form-label tag-field">
            <label htmlFor="edit-track-tags">
              내 태그<span>쉼표로 구분</span>
            </label>
            <TagInput
              id="edit-track-tags"
              options={tagSuggestions}
              name="tags"
              defaultValue={(draft.tags ?? []).join(", ")}
              placeholder="예: 드라이브, 잔잔한, 운동"
              maxLength={1000}
            />
          </div>
        </fieldset>
        <div className="track-quick-actions">
        {draft.source === "youtube" && (
          <>
            <button type="button" className="secondary" aria-label="YouTube 정보 가져오기" title="제목·아티스트·썸네일 가져오기" disabled={resetting || saving} onClick={async () => {
              const videoId = youtubeVideoId(draft.url || "");
              if (!videoId || resetting) return;
              const titleInput = form.current!.elements.namedItem("title") as HTMLInputElement;
              const artistInput = form.current!.elements.namedItem("artist") as HTMLInputElement;
              const before = { title: titleInput.value, artist: artistInput.value };
              setResetting(true);
              try {
                const metadata = await readYouTubeMetadata(videoId);
                if (!active.current) return;
                // Keep anything the user typed while the request was pending.
                if (titleInput.value === before.title) titleInput.value = metadata.title;
                if (artistInput.value === before.artist) artistInput.value = metadata.artist;
                setDraft((previous) => ({ ...previous, title: titleInput.value, artist: artistInput.value, artwork: metadata.artwork ?? previous.artwork }));
                setYoutubeMetadata(metadata);
                notify("영상 정보를 가져왔어요. 저장하기를 누르면 적용됩니다.");
              } catch (error) {
                if (active.current) notify(error instanceof Error ? error.message : "YouTube 영상 정보를 가져오지 못했어요.");
              } finally {
                if (active.current) setResetting(false);
              }
            }}>
              {resetting ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
              정보 가져오기
            </button>
          </>
        )}
        <button
          type="button"
          className="secondary"
          aria-label="플레이리스트에 추가"
          onClick={() => onAddToPlaylist(draft.id)}
        >
          <ListPlus size={16} />
          목록에 추가
        </button>
        {onSetHidden && <button type="button" className="secondary" aria-label={track.hidden ? "다시 표시" : "이 곡 숨기기"} disabled={hiding} onClick={async () => {
          if (hiding) return;
          setHiding(true);
          try { await onSetHidden(track.id, !track.hidden); }
          finally { if (active.current) setHiding(false); }
        }}>{track.hidden ? <Eye size={14} /> : <EyeOff size={14} />}{track.hidden ? "다시 표시" : "숨기기"}</button>}
        {sourceUrl && (
          <div className="track-source-actions">
            <button type="button" className="secondary" title="음악 원본 링크 복사" onClick={async () => {
              try {
                await navigator.clipboard.writeText(sourceUrl);
                if (active.current) notify("원본 링크를 복사했어요.");
              } catch {
                if (active.current) notify("원본 링크를 복사하지 못했어요.");
              }
            }}>
              <Copy size={14} />
              링크 복사
            </button>
            <a
              className="track-source-link"
              aria-label="음악 원본 링크 열기"
              title="음악 원본 링크 열기"
              href={sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={14} />
              원본
            </a>
          </div>
        )}
        </div>
        <TrackMarkersEditor track={editTrack} rows={markerRows} setRows={setMarkerRows} disabled={saving} getPosition={getPosition} onSeek={onSeekMarker}
          onOpenImport={event => { markerImportTrigger.current = event.currentTarget; setMarkerImportOpen(true); }} />
        {draft.source === "youtube" && draft.youtubeStart === undefined && onCreateSegments && (
          <YouTubeSegmentsEditor track={editTrack} rows={segmentRows} setRows={setSegmentRows} markerDraft={markerDraft}
            dirty={Boolean(segmentDraft || markerDraft)} disabled={saving} onCreate={onCreateSegments} />
        )}
        {draft.source === "youtube" && draft.youtubeStart !== undefined && <p className="edit-hint">원본 영상 구간 {formatTime(draft.youtubeStart)} → {formatTime(draft.youtubeEnd ?? 0)}</p>}
        <details className="track-more"><summary><Info size={13} />추가 정보 · 초기화</summary>
        {draft.note && (
          <div className="info-callout compact">
            <Info size={16} />
            <p>{draft.note}</p>
          </div>
        )}
        <div className="metadata-reset">
          <button
            type="button"
            className="secondary"
            disabled={resetting || saving}
            onClick={async () => {
              if (resetting) return;
              setResetting(true);
              try {
                const info = await readInitialTrackInfo(youtubeMetadata ? {
                  ...track,
                  initialInfo: {
                    ...(track.initialInfo ?? captureTrackInfo(track)),
                    title: youtubeMetadata.title,
                    artist: youtubeMetadata.artist,
                  },
                } : track);
                if (!active.current) return;
                setDraft((previous) => restoreTrackInfo(previous, info));
                setResetInfo(info);
                setEditRevision((version) => version + 1);
                notify(
                  track.source === "url"
                    ? "원본 파일에서 커버·가사 등 모든 정보를 새로 읽었어요. 저장하기를 누르면 적용됩니다."
                    : "처음 분석 정보로 되돌렸어요. 저장하기를 누르면 적용됩니다.",
                );
              } catch (error) {
                if (!active.current) return;
                notify(
                  error instanceof Error
                    ? error.message
                    : "원본 정보를 복원하지 못했습니다.",
                );
              } finally {
                if (active.current) setResetting(false);
              }
            }}
          >
            {resetting ? (
              <LoaderCircle size={14} className="spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            초기화
          </button>
          <p>
            {track.source === "url"
              ? "원본 파일을 다시 받아 제목·아티스트·앨범·장르·연도·커버·가사·재생 길이·형식·BPM을 새로 읽어요."
              : "제목·아티스트·앨범·장르·연도·커버·가사·BPM을 처음 분석한 값으로 되돌리고, 복원 가능한 한글 깨짐을 보정해요."}
            내 태그·좋아요·재생횟수·플레이리스트는 유지해요.
          </p>
        </div>
        <div className="play-count-reset">
          <button
            type="button"
            className="secondary"
            disabled={historySaving}
            onClick={() =>
              void onResetPlayCount(draft.id)
            }
          >
            <RefreshCw size={14} />
            재생횟수 초기화
          </button>
          <span>재생횟수만 0으로 바꾸며, 최근 재생 기록은 유지해요.</span>
        </div>
        </details>
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        <div className="dialog-actions">
          <button
            type="button"
            className="danger-button"
            onClick={() => void onRemove(track)}
          >
            <Trash2 size={16} />
            라이브러리에서 삭제
          </button>
          <button
            className="primary"
            type="submit"
            disabled={resetting || saving}
          >
            {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
            저장하기
          </button>
        </div>
      </form>
    </Dialog>
    {markerImportOpen && !inactive && <MarkerTextImportDialog track={editTrack} rows={markerRows} setRows={setMarkerRows} close={closeMarkerImport} notify={notify} />}
    </>
  );
}
