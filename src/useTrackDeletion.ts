import { useRef, useState } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { Playlist, Track } from "./types";
import type { Library } from "./useLibrary";
import type { Playback } from "./usePlayback";

interface TrackDeletionOptions {
  library: Pick<Library, "deleteTracks">;
  playback: Pick<Playback, "removeFromQueue">;
  playlistWriteBusy: RefObject<boolean>;
  setPlaylists: Dispatch<SetStateAction<Playlist[]>>;
  setSelectedTrackIds: Dispatch<SetStateAction<string[]>>;
  closeDeletedTrack: (ids: Set<string>) => void;
  notify: (message: string) => void;
}

export function useTrackDeletion({
  library, playback, playlistWriteBusy, setPlaylists, setSelectedTrackIds, closeDeletedTrack, notify,
}: TrackDeletionOptions) {
  const [deleteTargets, setDeleteTargets] = useState<Track[] | null>(null);
  const targetsRef = useRef<Track[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deletionError, setDeletionError] = useState("");
  const deletionBusy = useRef(false);

  function requestDeleteTracks(targets: Track[]) {
    if (deletionBusy.current || !targets.length) return;
    setDeletionError("");
    targetsRef.current = [...new Map(targets.map(track => [track.id, track])).values()];
    setDeleteTargets(targetsRef.current);
  }
  function closeDeletion() {
    if (deletionBusy.current) return;
    targetsRef.current = null;
    setDeleteTargets(null);
  }
  async function confirmDeletion() {
    const targets = targetsRef.current;
    if (!targets?.length || deletionBusy.current) return;
    if (playlistWriteBusy.current) {
      notify("플레이리스트 작업이 끝난 뒤 다시 삭제해 주세요.");
      return;
    }
    const ids = targets.map(track => track.id);
    setDeletionError("");
    deletionBusy.current = true;
    playlistWriteBusy.current = true;
    setDeleting(true);
    try {
      await library.deleteTracks(ids);
      const removed = new Set(ids);
      ids.forEach(id => playback.removeFromQueue(id));
      setPlaylists(previous => previous.map(list => ({ ...list, trackIds: list.trackIds.filter(id => !removed.has(id)) })));
      setSelectedTrackIds(previous => previous.filter(id => !removed.has(id)));
      closeDeletedTrack(removed);
      targetsRef.current = null;
      setDeleteTargets(null);
      notify(`${ids.length}곡을 라이브러리에서 삭제했어요.`);
    } catch {
      setDeletionError("삭제하지 못했습니다. 선택한 곡은 유지됩니다. 다시 시도해 주세요.");
    } finally {
      deletionBusy.current = false;
      playlistWriteBusy.current = false;
      setDeleting(false);
    }
  }
  return { deleteTargets, deleting, deletionError, requestDeleteTracks, closeDeletion, confirmDeletion };
}
