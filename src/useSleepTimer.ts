import { useEffect, useRef, useState } from "react";
import type { PlaybackMedia } from "./youtube-media";

export function useSleepTimer(
  getMedia: () => PlaybackMedia | null,
  onExpire: () => void,
  notify: (message: string) => void,
) {
  const [sleepDeadline, setSleepDeadline] = useState<number | null>(null);
  const [sleepSeconds, setSleepSeconds] = useState(0);
  const sleepPausedRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  useEffect(() => {
    if (!sleepDeadline) return;
    let fired = false;
    const tick = () => {
      if (fired) return;
      const remaining = Math.max(
        0,
        Math.ceil((sleepDeadline - Date.now()) / 1000),
      );
      setSleepSeconds(remaining);
      if (!remaining) {
        fired = true;
        sleepPausedRef.current = true;
        getMedia()?.pause();
        onExpireRef.current();
        setSleepDeadline(null);
        notify("슬립 타이머가 끝나 음악을 일시정지했어요.");
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [sleepDeadline, notify, getMedia]);
  function setSleepTimer(minutes: number | null) {
    sleepPausedRef.current = false;
    setSleepSeconds(minutes ? minutes * 60 : 0);
    setSleepDeadline(minutes ? Date.now() + minutes * 60000 : null);
    notify(
      minutes
        ? `${minutes}분 후 음악을 일시정지합니다.`
        : "슬립 타이머를 해제했어요.",
    );
  }
  return { sleepDeadline, sleepSeconds, sleepPausedRef, setSleepTimer };
}
