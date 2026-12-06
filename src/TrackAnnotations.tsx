import type { Track } from "./types";
import LyricsAvailability from "./LyricsAvailability";
const VISIBLE_TAG_LIMIT = 5;
export default function TrackAnnotations({
  track,
  loading,
  onCheck,
  showLyrics = true,
}: {
  track: Track;
  loading?: boolean;
  onCheck: () => void;
  showLyrics?: boolean;
}) {
  if (!showLyrics && !track.tags?.length) return null;
  return (
    <div className="track-annotations">
      {showLyrics && <LyricsAvailability track={track} loading={loading} onCheck={onCheck} />}
      {!!track.tags?.length && (
        <span className="track-user-tags" title={track.tags.join(", ")}>
          {track.tags.slice(0, VISIBLE_TAG_LIMIT).map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
          {track.tags.length > VISIBLE_TAG_LIMIT && <span>+{track.tags.length - VISIBLE_TAG_LIMIT}</span>}
        </span>
      )}
    </div>
  );
}
