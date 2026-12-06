import type { Playlist } from "./types";

export function appendTracks(playlist: Playlist, ids: string[]): Playlist {
  return {
    ...playlist,
    trackIds: [...new Set([...playlist.trackIds, ...ids])],
  };
}
export function removeTracks(playlist: Playlist, ids: string[]): Playlist {
  const removed = new Set(ids);
  return {
    ...playlist,
    trackIds: playlist.trackIds.filter((id) => !removed.has(id)),
  };
}

export function orderPlaylists(playlists: Playlist[]): Playlist[] {
  return [...playlists].sort(
    (a, b) =>
      (Number.isFinite(a.order) ? a.order! : Infinity) -
      (Number.isFinite(b.order) ? b.order! : Infinity),
  );
}
export function movePlaylist(
  playlists: Playlist[],
  id: string,
  targetId: string,
  after: boolean,
): Playlist[] {
  const moved = playlists.find((playlist) => playlist.id === id);
  if (
    !moved ||
    id === targetId ||
    !playlists.some((playlist) => playlist.id === targetId)
  )
    return playlists;
  const rest = playlists.filter((playlist) => playlist.id !== id);
  rest.splice(
    rest.findIndex((playlist) => playlist.id === targetId) + (after ? 1 : 0),
    0,
    moved,
  );
  return rest.map((playlist, order) => ({ ...playlist, order }));
}
