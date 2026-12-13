import { useEffect, useState } from "react";

export const TRACK_COLUMNS_KEY = "mytunes-hidden-track-columns";
export const trackColumns = [
  { id: "album", label: "앨범", width: 160 },
  { id: "genre", label: "장르", width: 110 },
  { id: "bpm", label: "BPM", width: 64 },
  { id: "source", label: "소스", width: 74 },
  { id: "plays", label: "재생횟수", width: 70 },
  { id: "duration", label: "재생 시간", width: 60 },
] as const;
export type TrackColumnId = (typeof trackColumns)[number]["id"];

function parseHiddenColumns(value: string | null): TrackColumnId[] {
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    return Array.isArray(parsed)
      ? trackColumns.filter(column => parsed.includes(column.id)).map(column => column.id)
      : [];
  } catch {
    return [];
  }
}
function readHiddenColumns() {
  try {
    return parseHiddenColumns(localStorage.getItem(TRACK_COLUMNS_KEY));
  } catch {
    return [];
  }
}

export function useTrackColumns() {
  const [hiddenColumns, setHiddenColumns] = useState<TrackColumnId[]>(readHiddenColumns);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === TRACK_COLUMNS_KEY || event.key === null) {
        setHiddenColumns(parseHiddenColumns(event.key === null ? null : event.newValue));
        setStorageError(false);
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function save(next: TrackColumnId[]) {
    setHiddenColumns(next);
    try {
      localStorage.setItem(TRACK_COLUMNS_KEY, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }
  return {
    hiddenColumns,
    storageError,
    toggleColumn: (id: TrackColumnId) => save(hiddenColumns.includes(id)
      ? hiddenColumns.filter(column => column !== id) : [...hiddenColumns, id]),
    resetColumns: () => save([]),
  };
}
