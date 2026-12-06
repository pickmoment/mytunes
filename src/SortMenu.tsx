import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowDownUp, Check, ChevronDown } from "lucide-react";
import type { Sort } from "./types";
const options: { value: Sort; label: string }[] = [
  { value: "added", label: "최근 추가순" },
  { value: "title", label: "제목순" },
  { value: "artist", label: "아티스트순" },
  { value: "bpm", label: "BPM 낮은순" },
  { value: "duration", label: "재생 시간순" },
  { value: "plays", label: "많이 재생한 순" },
  { value: "played", label: "최근 재생순" },
];
export default function SortMenu({
  value,
  onChange,
}: {
  value: Sort;
  onChange: (sort: Sort) => void;
}) {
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
    <div ref={ref} className="sort-menu">
      <button
        ref={trigger}
        className="sort-trigger"
        aria-label={`음악 정렬: ${options.find((option) => option.value === value)!.label}`}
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
        <span>{options.find((option) => option.value === value)!.label}</span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <div
          ref={list}
          id={id}
          tabIndex={-1}
          role="listbox"
          aria-label="음악 정렬 순서"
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
              <span>{option.label}</span>
              {option.value === value && <Check size={14} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
