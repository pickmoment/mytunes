import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { ArrowDown, ArrowUp, AudioLines, GripVertical, ListMusic, X } from "lucide-react";
import { Cover, IconButton } from "./ui";
import type { Track } from "./types";

interface QueuePanelProps {
  queue: string[];
  tracksById: ReadonlyMap<string, Track>;
  currentId?: string;
  playing: boolean;
  onClose: () => void;
  onPlay: (id: string) => Promise<void>;
  onReorder: (id: string, targetId: string, after: boolean) => void;
}
export default function QueuePanel({
  queue,
  tracksById,
  currentId,
  playing,
  onClose,
  onPlay,
  onReorder,
}: QueuePanelProps) {
  const visibleQueue = queue.filter(id => { const track = tracksById.get(id); return track && !track.hidden; });
  const listRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: string; targetId: string; after: boolean; startY: number; moved: boolean } | null>(null);
  const [drag, setDrag] = useState<typeof gesture.current>(null);
  function beginDrag(event: ReactPointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { id, targetId: id, after: false, startY: event.clientY, moved: false };
    setDrag(gesture.current);
  }
  function moveDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const current = gesture.current;
    if (!current) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-queue-id]");
    const rect = target?.getBoundingClientRect();
    const next = { ...current, targetId: target?.dataset.queueId ?? "", after: rect ? event.clientY > rect.top + rect.height / 2 : false, moved: current.moved || Math.abs(event.clientY - current.startY) > 4 };
    gesture.current = next;
    setDrag(next);
    const list = listRef.current;
    if (list) {
      const bounds = list.getBoundingClientRect();
      if (event.clientY < bounds.top + 25) list.scrollTop -= 12;
      else if (event.clientY > bounds.bottom - 25) list.scrollTop += 12;
    }
  }
  function endDrag(event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) {
    const current = gesture.current;
    gesture.current = null;
    setDrag(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!cancelled && current?.moved && current.targetId) onReorder(current.id, current.targetId, current.after);
  }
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
        재생을 시작한 결과 목록 · {visibleQueue.length}곡
      </p>
      {!visibleQueue.length && (
        <div className="queue-empty">
          <ListMusic size={30} />
          <p>
            음악을 재생하면
            <br />
            다음 곡을 여기서 볼 수 있어요.
          </p>
        </div>
      )}
      <div className="queue-list" ref={listRef}>
        {visibleQueue.map((id, index) => {
          const track = tracksById.get(id);
          return track ? (
            <div key={id} data-queue-id={id} className={`queue-row ${drag?.moved && drag.id === id ? "is-dragging" : ""} ${drag?.moved && drag.targetId === id && drag.id !== id ? drag.after ? "drop-after" : "drop-before" : ""}`}>
            <IconButton label={`${track.title} 순서 변경`} title="드래그하여 순서 변경 · Alt+↑/↓" className="queue-drag-handle"
              onPointerDown={event => beginDrag(event, id)} onPointerMove={moveDrag} onPointerUp={event => endDrag(event)} onPointerCancel={event => endDrag(event, true)} onLostPointerCapture={event => endDrag(event, true)}
              onKeyDown={event => {
                if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
                event.preventDefault(); event.stopPropagation();
                const target = visibleQueue[index + (event.key === "ArrowDown" ? 1 : -1)];
                if (target) onReorder(id, target, event.key === "ArrowDown");
              }}><GripVertical size={15} /></IconButton>
            <button
              className={`queue-track ${currentId === id ? "active" : ""}`}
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
            <div className="queue-order-actions">
              <IconButton label={`${track.title} 위로 이동`} disabled={index === 0} onClick={() => onReorder(id, visibleQueue[index - 1], false)}><ArrowUp size={13} /></IconButton>
              <IconButton label={`${track.title} 아래로 이동`} disabled={index === visibleQueue.length - 1} onClick={() => onReorder(id, visibleQueue[index + 1], true)}><ArrowDown size={13} /></IconButton>
            </div>
            </div>
          ) : null;
        })}
      </div>
    </aside>
  );
}
