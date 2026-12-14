export const PLAYBACK_SESSION_KEY = "mytunes-playback-session";
export interface PlaybackSession {
  version: 1;
  currentId?: string;
  queue: string[];
  position: number;
  volume: number;
  muted: boolean;
  // The legacy shared rate is now the music-library preference.
  playbackRate: number;
  channelPlaybackRate?: number;
  shuffle: boolean;
  repeat: 0 | 1 | 2;
  counted: boolean;
  ended: boolean;
}
export function readPlaybackSession(): PlaybackSession | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAYBACK_SESSION_KEY) || "null");
    if (!saved || saved.version !== 1) return;
    const number = (value: unknown, fallback: number, min: number, max: number) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
    const playbackRate = number(saved.playbackRate, 1, 0.25, 4);
    return {
      version: 1,
      currentId: typeof saved.currentId === "string" ? saved.currentId : undefined,
      queue: Array.isArray(saved.queue) ? [...new Set<string>(saved.queue.filter((id: unknown): id is string => typeof id === "string").slice(0, 10000))] : [],
      position: number(saved.position, 0, 0, Number.MAX_SAFE_INTEGER),
      volume: number(saved.volume, 0.7, 0, 1),
      muted: saved.muted === true,
      playbackRate,
      channelPlaybackRate: number(saved.channelPlaybackRate, playbackRate, 0.25, 4),
      shuffle: saved.shuffle === true,
      repeat: saved.repeat === 1 || saved.repeat === 2 ? saved.repeat : 0,
      counted: saved.counted === true,
      ended: saved.ended === true,
    };
  } catch { return; }
}
export function writePlaybackSession(session: PlaybackSession) {
  try { localStorage.setItem(PLAYBACK_SESSION_KEY, JSON.stringify(session)); }
  catch { /* Playback still works when browser preferences cannot be stored. */ }
}
