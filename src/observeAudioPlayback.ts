const events = [
  "playing", "pause", "ended", "seeking", "seeked", "timeupdate", "loadedmetadata",
] as const;

// One frame loop per subscriber; media events also refresh while paused or seeking.
export function observeAudioPlayback(audio: HTMLAudioElement, update: () => void) {
  let frame = 0;
  let active = true;
  const tick = () => {
    if (!active) return;
    update();
    if (!audio.paused && !audio.ended) frame = requestAnimationFrame(tick);
  };
  const refresh = () => {
    cancelAnimationFrame(frame);
    tick();
  };
  events.forEach((event) => audio.addEventListener(event, refresh));
  refresh();
  return () => {
    active = false;
    cancelAnimationFrame(frame);
    events.forEach((event) => audio.removeEventListener(event, refresh));
  };
}
