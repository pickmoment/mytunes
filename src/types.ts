export interface YouTubeSegment { title: string; start: number; end: number }

export interface TrackMarker { id: string; title?: string; time: number }

export interface Track {
  id: string;
  title: string;
  fileName?: string;
  initialInfo?: InitialTrackInfo;
  userEdits?: UserTrackEdits;
  artist: string;
  album: string;
  genre: string;
  tags?: string[];
  year?: number;
  bpm?: number;
  bpmSource?: "tag" | "analysis" | "manual";
  bpmRepairPending?: boolean;
  duration: number;
  source: "local" | "url" | "demo" | "youtube";
  url?: string;
  youtubeStart?: number;
  youtubeEnd?: number;
  youtubeSegments?: YouTubeSegment[];
  markers?: TrackMarker[];
  hidden?: boolean;
  blob?: Blob;
  localFile?: { folderId: string; folderName: string; path: string };
  artwork?: string;
  format: string;
  size: number;
  favorite: boolean;
  addedAt: number;
  playCount?: number;
  playCountResetAt?: number;
  lastPlayedAt?: number;
  recentRemovedAt?: number;
  lyrics?: EmbeddedLyrics;
  lyricsVersion?: number;
  lyricsStatus?: "found" | "none" | "unavailable";
  analysis: "pending" | "done" | "unavailable";
  note?: string;
}
export type UserTrackEdits = Partial<Pick<Track, "title" | "artist" | "album" | "genre"> & { year: number | null; bpm: number | null }>;
export type InitialTrackInfo = Pick<
  Track,
  | "title"
  | "artist"
  | "album"
  | "genre"
  | "year"
  | "bpm"
  | "bpmSource"
  | "analysis"
  | "note"
> & Partial<Pick<Track, "artwork" | "lyrics" | "lyricsVersion" | "lyricsStatus" | "duration" | "format" | "size">>;
export type ListeningHistory = Pick<
  Track,
  "id" | "playCount" | "playCountResetAt" | "lastPlayedAt" | "recentRemovedAt"
>;
export interface LyricLine {
  time: number;
  text: string;
}
export interface EmbeddedLyrics {
  text: string;
  lines: LyricLine[];
  language?: string;
}
export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  order?: number;
}
export interface Filters {
  query: string;
  genre: string;
  source: string;
  minBpm: string;
  maxBpm: string;
  unknownBpm: boolean;
  tags: string[];
}
export type Sort =
  "added" | "title" | "artist" | "bpm" | "duration" | "plays" | "played";
export type SortDirection = "asc" | "desc";
