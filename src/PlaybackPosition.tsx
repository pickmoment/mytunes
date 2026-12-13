import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { formatTime } from "./library";
import { markerTime } from "./markers";
import { parseVideoTime } from "./youtube-segments";

export default function PlaybackPosition({ position, duration, disabled, getPosition, onSeek }: {
  position: number;
  duration: number;
  disabled: boolean;
  getPosition: () => number;
  onSeek: (time: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState("");
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const available = !disabled && Number.isFinite(duration) && duration > 0;

  useEffect(() => {
    if (!available) setOpen(false);
  }, [available]);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function move(delta: number) {
    const next = Math.max(0, Math.min(duration, getPosition() + delta));
    onSeek(next);
    setTime(markerTime(next));
    setError("");
  }

  return <div className="position-control" ref={ref} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (event.key === "Escape") { event.stopPropagation(); close(); }
  }}>
    <button ref={trigger} type="button" className="position-trigger" aria-label={`재생 위치 세밀 조절, ${formatTime(position)}`}
      title="시간을 눌러 세밀하게 이동" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      disabled={!available} onClick={() => {
        if (open) close();
        else { setTime(markerTime(getPosition())); setError(""); setOpen(true); }
      }}>{formatTime(position)}</button>
    {open && available && <div id={id} className="speed-popover position-popover" role="dialog" aria-label="재생 위치 세밀 조절">
      <div className="speed-heading"><strong>재생 위치 세밀 조절</strong><button ref={closeButton} type="button" aria-label="재생 위치 조절 닫기" onClick={close}><X size={18} /></button></div>
      <div className="position-readout">{formatTime(position)} <small>/ {formatTime(duration)}</small></div>
      <div className="position-steps" role="group" aria-label="초 단위 이동">
        {[-5, -1, 1, 5].map(delta => <button key={delta} type="button" aria-label={`${Math.abs(delta)}초 ${delta < 0 ? "뒤로" : "앞으로"}`}
          disabled={delta < 0 ? position <= 0 : position >= duration} onClick={() => move(delta)}>{delta > 0 ? "+" : "−"}{Math.abs(delta)}초</button>)}
      </div>
      <form className="position-form" onSubmit={event => {
        event.preventDefault();
        const target = parseVideoTime(time);
        if (target === undefined || target < 0 || target > duration) {
          setError(`0:00부터 ${markerTime(duration)} 사이 시간을 입력해 주세요.`);
          return;
        }
        onSeek(target);
        close();
      }}>
        <label htmlFor={`${id}-time`}>원하는 시간 <small>분:초 또는 초</small></label>
        <div><input id={`${id}-time`} type="text" placeholder="1:23.5" value={time} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
          onChange={event => { setTime(event.target.value); setError(""); }} /><button type="submit" className="primary">이동</button></div>
        {error && <p id={`${id}-error`} role="alert">{error}</p>}
      </form>
    </div>}
  </div>;
}
