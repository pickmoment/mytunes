export const TRACK_PROGRESS_KEY = "mytunes-track-progress";
export const RESUME_MIN_DURATION = 10 * 60;

export function readTrackProgress(): Map<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(TRACK_PROGRESS_KEY) || "null");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return new Map();
    return new Map(Object.entries(saved).filter((entry): entry is [string, number] =>
      typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0,
    ));
  } catch { return new Map(); }
}

export function writeTrackProgress(progress: Map<string, number>) {
  try { localStorage.setItem(TRACK_PROGRESS_KEY, JSON.stringify(Object.fromEntries(progress))); }
  catch { /* Keep listening when browser storage is unavailable. */ }
}
