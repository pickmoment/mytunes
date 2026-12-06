import { useEffect, useRef, useState } from "react";
import { Moon, Repeat2, RotateCcw, X } from "lucide-react";
import { formatTime } from "./library";
import type { TrackMarker } from "./types";
import MarkerSelect from "./MarkerSelect";
type Props = {
  youtube?: boolean;
  markers?: TrackMarker[];
  rate: number;
  onChange: (rate: number) => void;
  sleepSeconds: number;
  sleepActive: boolean;
  onSleep: (minutes: number | null) => void;
  loop: { start: number; end: number } | null;
  onLoop: (start: number, end: number) => void;
  onClearLoop: () => void;
  trackId?: string;
  duration: number;
  getPosition: () => number;
};
export default function PlaybackSpeed({
  youtube = false,
  markers = [],
  rate,
  onChange,
  sleepSeconds,
  sleepActive,
  onSleep,
  loop,
  onLoop,
  onClearLoop,
  trackId,
  duration,
  getPosition,
}: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"speed" | "sleep" | "loop">("speed");
  const [minutes, setMinutes] = useState("30");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setStart("");
    setEnd("");
  }, [trackId]);
  useEffect(() => {
    if (!open) return;
    if (mode === "speed") slider.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, mode]);
  const statusSummary = `재생 설정, 속도 ${Number(rate.toFixed(2))}배, ${sleepActive ? `슬립 타이머 ${formatTime(sleepSeconds)} 남음` : "슬립 타이머 꺼짐"}, ${loop ? `A–B 반복 ${formatTime(loop.start)} ~ ${formatTime(loop.end)}` : "A–B 반복 꺼짐"}`;
  return (
    <div
      ref={ref}
      className="speed-control"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        className={`speed-trigger playback-settings-trigger ${rate !== 1 || sleepActive || loop ? "is-adjusted" : ""}`}
        aria-label={statusSummary}
        title={statusSummary}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="playback-setting-rate" aria-hidden="true">{Number(rate.toFixed(2))}×</span>
        {sleepActive && <span className="playback-setting-status" aria-hidden="true"><Moon size={10} /></span>}
        {loop && <span className="playback-setting-status" aria-hidden="true"><Repeat2 size={10} /></span>}
      </button>
      {open && (
        <div className="speed-popover" role="dialog" aria-label="재생 설정">
          <div className="speed-heading">
            <strong>나에게 맞는 재생</strong>
            <button
              aria-label="재생 설정 닫기"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <X size={15} />
            </button>
          </div>
          <div
            className="playback-tabs"
            role="group"
            aria-label="재생 설정 종류"
          >
            <button
              aria-pressed={mode === "speed"}
              onClick={() => setMode("speed")}
            >
              속도
            </button>
            <button
              aria-pressed={mode === "sleep"}
              onClick={() => setMode("sleep")}
            >
              <Moon size={12} />
              타이머
            </button>
            <button
              aria-pressed={mode === "loop"}
              onClick={() => setMode("loop")}
            >
              <Repeat2 size={12} />
              A–B 반복
            </button>
          </div>
          {mode === "speed" ? (
            <>
              <div className="speed-value">
                {Number(rate.toFixed(2))}
                <small>×</small>
              </div>
              <input
                ref={slider}
                type="range"
                aria-label="재생 속도"
                aria-valuetext={`${rate}배속`}
                min="0.5"
                max="2"
                step="0.05"
                value={rate}
                onChange={(event) => onChange(Number(event.target.value))}
                style={
                  {
                    "--progress": `${((rate - 0.5) / 1.5) * 100}%`,
                  } as React.CSSProperties
                }
              />
              <div className="speed-presets">
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => (
                  <button
                    key={value}
                    aria-pressed={rate === value}
                    onClick={() => onChange(value)}
                  >
                    {value}×
                  </button>
                ))}
              </div>
              <button className="speed-reset" onClick={() => onChange(1)}>
                <RotateCcw size={12} />
                기본 속도로
              </button>
              <p>{youtube ? "영상이 지원하는 가장 가까운 속도로 재생해요." : "음높이는 유지하고, 템포만 바꿔요."}</p>
            </>
          ) : mode === "sleep" ? (
            <>
              <div className="sleep-status">
                {sleepActive ? (
                  <>
                    <span>재생 정지까지</span>
                    <strong>{formatTime(sleepSeconds)}</strong>
                  </>
                ) : (
                  <>
                    <Moon size={23} />
                    <span>음악과 함께 잠들어도 편안하게.</span>
                  </>
                )}
              </div>
              <div className="sleep-presets">
                {[5, 10, 15, 30, 45, 60].map((value) => (
                  <button key={value} onClick={() => onSleep(value)}>
                    {value}분
                  </button>
                ))}
              </div>
              <div className="sleep-custom">
                <label>
                  직접 설정
                  <input
                    type="number"
                    min="1"
                    max="180"
                    step="1"
                    aria-label="슬립 타이머 시간(분)"
                    value={minutes}
                    onChange={(event) => setMinutes(event.target.value)}
                  />
                </label>
                <button
                  className="primary"
                  disabled={
                    !Number.isInteger(Number(minutes)) ||
                    Number(minutes) < 1 ||
                    Number(minutes) > 180
                  }
                  onClick={() => onSleep(Number(minutes))}
                >
                  분 후 정지
                </button>
              </div>
              {sleepActive && (
                <button
                  className="playback-cancel"
                  onClick={() => onSleep(null)}
                >
                  타이머 해제
                </button>
              )}
            </>
          ) : (
            <>
              <p className="loop-description">
                반복할 시작점 A와 끝점 B를 지정하세요.
              </p>
              <div className="loop-points">
                <label>
                  A · 시작(초)
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    aria-label="구간 시작(초)"
                    value={start}
                    onChange={(event) => setStart(event.target.value)}
                  />
                  <MarkerSelect label="반복 시작 마커" markers={markers} onSelect={time => setStart(String(time))} />
                  <button
                    disabled={!trackId}
                    onClick={() => setStart(getPosition().toFixed(1))}
                  >
                    현재 위치를 A로
                  </button>
                </label>
                <label>
                  B · 끝(초)
                  <input
                    type="number"
                    min="0"
                    max={duration || undefined}
                    step="0.1"
                    aria-label="구간 끝(초)"
                    value={end}
                    onChange={(event) => setEnd(event.target.value)}
                  />
                  <MarkerSelect label="반복 끝 마커" markers={markers} onSelect={time => setEnd(String(time))} />
                  <button
                    disabled={!trackId}
                    onClick={() => setEnd(getPosition().toFixed(1))}
                  >
                    현재 위치를 B로
                  </button>
                </label>
              </div>
              <button
                className="primary loop-apply"
                aria-pressed={!!loop}
                disabled={!loop && (!trackId || start === "" || end === "")}
                onClick={() =>
                  loop ? onClearLoop() : onLoop(Number(start), Number(end))
                }
              >
                {loop ? "구간 반복 해제" : "구간 반복 켜기"}
              </button>
              {loop && (
                <p className="loop-active">
                  {formatTime(loop.start)} → {formatTime(loop.end)} 반복 설정됨
                </p>
              )}
              <p>다른 곡으로 바꾸면 구간 설정이 해제돼요.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
