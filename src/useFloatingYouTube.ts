import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from "react";

const KEY = "mytunes-youtube-layout";
const GAP = 12;
export interface VideoLayout { x: number; y: number; width: number; height: number; docked: boolean }
type Viewport = { width: number; height: number; playerHeight: number };
function viewport(): Viewport {
  const styles = getComputedStyle(document.documentElement);
  return {
    width: document.documentElement.clientWidth || window.innerWidth,
    height: document.documentElement.clientHeight || window.innerHeight,
    playerHeight: parseFloat(styles.getPropertyValue("--youtube-native-player-height")) || 96,
  };
}
export function constrainVideo(layout: VideoLayout, view: Viewport, chrome = 38): VideoLayout {
  const maxWidth = Math.max(1, view.width - GAP * 2);
  const maxHeight = Math.max(1, view.height - view.playerHeight - GAP * 2 - chrome);
  const width = Math.min(maxWidth, Math.max(Math.min(240, maxWidth), layout.width));
  const height = Math.min(maxHeight, Math.max(Math.min(200, maxHeight), layout.height));
  const x = Math.max(GAP, Math.min(layout.x, view.width - GAP - width));
  const y = Math.max(GAP, Math.min(layout.y, view.height - view.playerHeight - GAP - height - chrome));
  return { ...layout, x, y, width, height };
}
function initialLayout(): VideoLayout {
  const view = viewport();
  const fallback = { x: view.width - 372, y: view.height - view.playerHeight - 253, width: 360, height: 203, docked: false };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved && [saved.x, saved.y, saved.width, saved.height].every((value) => typeof value === "number" && Number.isFinite(value)))
      return constrainVideo({ ...saved, docked: saved.docked === true }, view);
  } catch { /* Use the default layout if storage is unavailable. */ }
  return constrainVideo(fallback, view);
}
const same = (a: VideoLayout, b: VideoLayout) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.docked === b.docked;

export function useFloatingYouTube(
  panel: RefObject<HTMLElement | null>,
  video: RefObject<HTMLDivElement | null>,
  dockTarget: RefObject<HTMLDivElement | null>,
) {
  const [layout, setLayout] = useState(initialLayout);
  const [dock, setDock] = useState({ x: 12, y: 12, width: 260, height: 96 });
  const [adjusting, setAdjusting] = useState(false);
  const chrome = useRef(38);
  const gesture = useRef<{ id: number; x: number; y: number; start: VideoLayout; resize: boolean } | null>(null);
  const current = useRef(layout);
  current.current = layout;
  const change = (next: VideoLayout) => {
    const bounded = constrainVideo(next, viewport(), chrome.current);
    current.current = bounded;
    setLayout((previous) => same(previous, bounded) ? previous : bounded);
  };
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(layout)); } catch { /* Optional preference. */ }
  }, [layout]);
  useLayoutEffect(() => {
    const element = panel.current!;
    const update = () => {
      const rect = element.getBoundingClientRect();
      const videoRect = video.current!.getBoundingClientRect();
      if (rect.height && videoRect.height) {
        if (!current.current.docked) chrome.current = rect.height - videoRect.height;
        document.documentElement.style.setProperty("--youtube-panel-height", `${rect.height}px`);
      }
      const target = dockTarget.current?.getBoundingClientRect();
      if (target?.width) setDock((previous) => previous.x === target.x && previous.y === target.y && previous.width === target.width && previous.height === target.height ? previous : { x: target.x, y: target.y, width: target.width, height: target.height });
      change(current.current);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (dockTarget.current) observer.observe(dockTarget.current);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      document.documentElement.style.removeProperty("--youtube-panel-height");
    };
  }, [panel, video, dockTarget, layout.docked]);
  function begin(event: PointerEvent<HTMLButtonElement>, resize: boolean) {
    if (event.button !== 0) return;
    event.preventDefault();
    const rect = panel.current!.getBoundingClientRect();
    const start = current.current.docked
      ? { x: rect.x, y: rect.y, width: rect.width, height: 200, docked: false }
      : current.current;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start, resize };
    change(start);
    setAdjusting(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    change(active.resize
      ? { ...active.start, width: active.start.width + dx, height: active.start.height + dy }
      : { ...active.start, x: active.start.x + dx, y: active.start.y + dy });
  }
  function end(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    gesture.current = null;
    setAdjusting(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function keys(event: KeyboardEvent<HTMLButtonElement>, resize: boolean) {
    const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 40 : 10;
    const start = current.current;
    if (start.docked) return;
    change(resize
      ? { ...start, width: start.width + direction[0] * step, height: start.height + direction[1] * step }
      : { ...start, x: start.x + direction[0] * step, y: start.y + direction[1] * step });
  }
  const handle = (resize: boolean) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => begin(event, resize),
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: () => { gesture.current = null; setAdjusting(false); },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => keys(event, resize),
  });
  const style = {
    left: layout.docked ? dock.x : layout.x,
    top: layout.docked ? dock.y : layout.y,
    width: layout.docked ? dock.width : layout.width,
    height: layout.docked ? dock.height : undefined,
    "--youtube-dock-height": `${dock.height}px`,
    "--youtube-video-height": `${layout.docked ? Math.max(1, dock.height - chrome.current) : layout.height}px`,
  } as CSSProperties;
  return {
    style, docked: layout.docked, adjusting,
    moveHandle: handle(false), resizeHandle: handle(true),
    toggleDock: () => change({ ...current.current, docked: !current.current.docked }),
    reset: () => {
      const view = viewport();
      change({ x: view.width - 372, y: view.height - view.playerHeight - 253, width: 360, height: 203, docked: false });
    },
  };
}
