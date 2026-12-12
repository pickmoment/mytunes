import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, Check, ChevronDown } from "lucide-react";
import { defaultSortDirection } from "./library";
import type { Sort, SortDirection } from "./types";
export interface SortOption { value: Sort; asc: string; desc: string }
const defaultOptions: SortOption[] = [
  { value: "added", asc: "오래된 추가순", desc: "최근 추가순" },
  { value: "title", asc: "제목 가나다순", desc: "제목 역순" },
  { value: "artist", asc: "아티스트 가나다순", desc: "아티스트 역순" },
  { value: "bpm", asc: "BPM 낮은순", desc: "BPM 높은순" },
  { value: "duration", asc: "재생 시간 짧은순", desc: "재생 시간 긴순" },
  { value: "plays", asc: "적게 재생한 순", desc: "많이 재생한 순" },
  { value: "played", asc: "오래된 재생순", desc: "최근 재생순" },
];
export default function SortMenu({
  value,
  onChange,
  direction,
  onDirectionChange,
  options = defaultOptions,
  labelPrefix = "음악 정렬",
  listLabel = "음악 정렬 순서",
}: {
  value: Sort;
  onChange: (sort: Sort) => void;
  direction: SortDirection;
  onDirectionChange: () => void;
  options?: readonly SortOption[];
  labelPrefix?: string;
  listLabel?: string;
}) {
  const selected = options.find((option) => option.value === value)!;
  const label = selected[direction];
  const nextLabel = selected[direction === "asc" ? "desc" : "asc"];
  const [open, setOpen] = useState(false);
  const [upward, setUpward] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  function close(restore = false) {
    setOpen(false);
    if (restore) trigger.current?.focus();
  }
  function show(index = options.findIndex((option) => option.value === value)) {
    setActive(index);
    setOpen(true);
  }
  useLayoutEffect(() => {
    if (!open) return;
    const rect = trigger.current?.getBoundingClientRect();
    const player =
      document.querySelector(".player")?.getBoundingClientRect().height ?? 0;
    if (rect) {
      const height = list.current?.getBoundingClientRect().height ?? 260;
      setUpward(
        innerHeight - player - rect.bottom < height + 12 &&
          rect.top > height + 12,
      );
    }
    list.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const reposition = () => close();
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", reposition);
    };
  }, [open]);
  return (
    <div className="sort-controls">
      <div ref={ref} className="sort-menu">
        <button
          ref={trigger}
          className="sort-trigger"
          aria-label={`${labelPrefix}: ${label}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => (open ? close(true) : show())}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              show(event.key === "ArrowUp" ? options.length - 1 : undefined);
            }
          }}
        >
          <ArrowDownUp size={15} />
          <span>{label}</span>
          <ChevronDown size={13} />
        </button>
        {open && (
          <div
            ref={list}
            id={id}
            tabIndex={-1}
            role="listbox"
            aria-label={listLabel}
            aria-activedescendant={`${id}-${active}`}
            className={`sort-options ${upward ? "opens-up" : ""}`}
            onKeyDown={(event) => {
              if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                event.preventDefault();
                setActive((index) =>
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? options.length - 1
                      : (index +
                          (event.key === "ArrowDown" ? 1 : -1) +
                          options.length) %
                        options.length,
                );
              } else if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onChange(options[active].value);
                close(true);
              } else if (event.key === "Escape") {
                event.preventDefault();
                close(true);
              } else if (event.key === "Tab") {
                close(true);
              }
            }}
          >
            {options.map((option, index) => (
              <div
                key={option.value}
                id={`${id}-${index}`}
                role="option"
                aria-selected={option.value === value}
                className={`sort-option ${active === index ? "is-focused" : ""}`}
                onPointerMove={() => setActive(index)}
                onClick={() => {
                  onChange(option.value);
                  close(true);
                }}
              >
                <span>{option[option.value === value ? direction : defaultSortDirection(option.value)]}</span>
                {option.value === value && <Check size={14} />}
              </div>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        className="sort-direction"
        aria-label={`정렬 방향 전환: ${nextLabel}`}
        title={`${label} · ${nextLabel}으로 전환`}
        onClick={onDirectionChange}
      >
        {direction === "asc" ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
      </button>
    </div>
  );
}
