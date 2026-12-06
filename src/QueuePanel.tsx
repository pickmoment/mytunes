import { useMemo } from "react";
import { AudioLines, ListMusic, X } from "lucide-react";
import { Cover, IconButton } from "./ui";
import type { Track } from "./types";

interface QueuePanelProps {
  queue: string[];
  tracks: Track[];
  currentId?: string;
  playing: boolean;
  onClose: () => void;
  onPlay: (id: string) => Promise<void>;
}
export default function QueuePanel({
  queue,
  tracks,
  currentId,
  playing,
  onClose,
  onPlay,
}: QueuePanelProps) {
  const byId = useMemo(
    () => new Map(tracks.map((track) => [track.id, track])),
    [tracks],
  );
  return (
    <aside className="queue-panel" aria-label="재생 대기열">
      <div className="queue-heading">
        <div>
          <span className="eyebrow">UP NEXT</span>
          <h2>지금의 플레이리스트</h2>
        </div>
        <IconButton label="대기열 닫기" onClick={onClose}>
          <X size={19} />
        </IconButton>
      </div>
      <p className="queue-description">
        재생을 시작한 결과 목록 · {queue.length}곡
      </p>
      {!queue.length && (
        <div className="queue-empty">
          <ListMusic size={30} />
          <p>
            음악을 재생하면
            <br />
            다음 곡을 여기서 볼 수 있어요.
          </p>
        </div>
      )}
      <div className="queue-list">
        {queue.map((id, index) => {
          const track = byId.get(id);
          return track ? (
            <button
              className={`queue-track ${currentId === id ? "active" : ""}`}
              key={id}
              onClick={() => void onPlay(id)}
            >
              <span className="queue-index">
                {currentId === id && playing ? (
                  <AudioLines size={15} />
                ) : (
                  index + 1
                )}
              </span>
              <Cover track={track} />
              <span>
                <strong>{track.title}</strong>
                <small>{track.artist}</small>
              </span>
              {currentId === id && <span className="queue-now">NOW</span>}
            </button>
          ) : null;
        })}
      </div>
    </aside>
  );
}
