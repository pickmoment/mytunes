import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Disc3, X } from "lucide-react";
import type { Track } from "./types";

const palette = ["moss", "rose", "sand", "blue", "violet", "copper"];
const colorFor = (id: string) =>
  palette[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % palette.length];
export function Cover({
  track,
  className = "",
}: {
  track?: Track;
  className?: string;
}) {
  return (
    <div
      className={`cover ${track ? colorFor(track.id) : "moss"} ${className}`}
    >
      {track?.artwork ? (
        <img src={track.artwork} alt={`${track.album || track.title} 커버`} />
      ) : (
        <>
          <div className="cover-orbit" />
          <Disc3 aria-hidden="true" />
        </>
      )}
    </div>
  );
}
export function IconButton({
  children,
  label,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`icon-button ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
export function Dialog({
  title,
  eyebrow,
  children,
  close,
  closeDisabled = false,
  inactive = false,
  className = "",
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  close: () => void;
  closeDisabled?: boolean;
  inactive?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inactive) return;
    const before = document.activeElement as HTMLElement | null;
    const elements = () =>
      [
        ...(ref.current?.querySelectorAll<HTMLElement>(
          "button, input, select, textarea, a[href]",
        ) ?? []),
      ].filter((e) => !e.hasAttribute("disabled"));
    elements()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !closeDisabled) close();
      if (e.key === "Tab") {
        const all = elements();
        if (e.shiftKey && document.activeElement === all[0]) {
          e.preventDefault();
          all.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === all.at(-1)) {
          e.preventDefault();
          all[0]?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus();
    };
  }, [close, closeDisabled, inactive]);
  return (
    <div
      className="modal-backdrop"
      style={inactive ? { display: "none" } : undefined}
      aria-hidden={inactive || undefined}
      inert={inactive}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !closeDisabled) close();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`dialog ${className}`}
      >
        <IconButton label="닫기" className="dialog-close" onClick={close} disabled={closeDisabled}>
          <X size={20} />
        </IconButton>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
