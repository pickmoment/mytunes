import { useCallback, useSyncExternalStore } from "react";
import type { PlaybackMedia } from "./youtube-media";

const events = ["timeupdate", "seeking", "seeked", "loadedmetadata", "emptied"];

// Subscribe only where progress is displayed, so a clock tick cannot rerender the library.
export function useAudioPosition(getAudio: () => PlaybackMedia | null) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const audio = getAudio();
      events.forEach((event) => audio?.addEventListener(event, onChange));
      return () =>
        events.forEach((event) => audio?.removeEventListener(event, onChange));
    },
    [getAudio],
  );
  const getSnapshot = useCallback(
    () => getAudio()?.currentTime ?? 0,
    [getAudio],
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => 0);
}
