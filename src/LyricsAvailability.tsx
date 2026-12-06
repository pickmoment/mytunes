import { Captions, FileText, LoaderCircle } from "lucide-react";
import type { Track } from "./types";
export default function LyricsAvailability({
  track,
  loading = false,
  onCheck,
}: {
  track: Track;
  loading?: boolean;
  onCheck: () => void;
}) {
  if (track.source === "youtube") return <span className="lyrics-badge" title="YouTube 영상의 내장 가사는 읽을 수 없습니다.">내장 가사 미지원</span>;
  const synced = !!track.lyrics?.lines.length;
  const found = !!track.lyrics?.text;
  const text = loading
    ? "가사 확인 중"
    : found
      ? synced
        ? "싱크 가사"
        : "일반 가사"
      : track.lyricsStatus === "none"
        ? "가사 없음"
        : track.lyricsStatus === "unavailable"
          ? "가사 확인 실패"
          : "가사 미확인";
  const description = found
    ? synced
      ? "가사 있음 · 시간 정보 포함 · 현재 구절 강조와 자동 스크롤 지원"
      : "가사 있음 · 시간 정보 없는 일반 가사"
    : track.lyricsStatus === "none"
      ? "음악 파일에 포함된 가사가 없습니다."
      : "눌러서 음악 파일의 내장 가사 여부를 확인합니다.";
  const icon = loading ? (
    <LoaderCircle size={10} className="spin" />
  ) : synced ? (
    <Captions size={11} />
  ) : (
    <FileText size={10} />
  );
  const className = `lyrics-badge ${found ? "has-lyrics" : ""} ${synced ? "synced" : ""}`;
  return found || track.lyricsStatus === "none" ? (
    <span className={className} title={description}>
      {icon}
      {text}
    </span>
  ) : (
    <button
      type="button"
      className={className}
      title={description}
      disabled={loading}
      onClick={onCheck}
      aria-label={`${track.title} 가사 확인`}
    >
      {icon}
      {text}
    </button>
  );
}
