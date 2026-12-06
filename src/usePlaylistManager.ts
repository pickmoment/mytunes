import { useRef, useState } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { Playlist, Track } from "./types";
import { movePlaylist } from "./playlists";
import { storage } from "./storage";
import { AppError } from "./app-errors";

interface PlaylistManagerOptions {
  playlists: Playlist[];
  setPlaylists: Dispatch<SetStateAction<Playlist[]>>;
  tracksById: ReadonlyMap<string, Track>;
  selectedPlaylist?: Playlist;
  setSelectedTrackIds: Dispatch<SetStateAction<string[]>>;
  changeView: (view: string) => void;
  closeModal: () => void;
  onOpenComposer: () => void;
  onOpenRename: () => void;
  onDeleted: () => void;
  notify: (message: string) => void;
}

export function usePlaylistManager({
  playlists,
  setPlaylists,
  tracksById,
  selectedPlaylist,
  setSelectedTrackIds,
  changeView,
  closeModal,
  onOpenComposer,
  onOpenRename,
  onDeleted,
  notify,
}: PlaylistManagerOptions) {
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string>();
  const [renameValue, setRenameValue] = useState("");
  const [playlistName, setPlaylistName] = useState("");
  const [playlistMode, setPlaylistMode] = useState<"existing" | "new">("new");
  const [playlistCandidateIds, setPlaylistCandidateIds] = useState<string[]>(
    [],
  );
  const [playlistIncludeTracks, setPlaylistIncludeTracks] = useState(true);
  const [playlistDestinations, setPlaylistDestinations] = useState<string[]>(
    [],
  );
  const [playlistSaving, setPlaylistSaving] = useState(false);
  const playlistWriteBusy = useRef(false);
  const [playlistTargetHint, setPlaylistTargetHint] = useState<string>();
  const playlistCandidates = playlistCandidateIds
    .map((id) => tracksById.get(id))
    .filter((t): t is Track => !!t);
  function openPlaylistComposer(ids: string[] = [], empty = false) {
    setPlaylistCandidateIds([...new Set(ids)]);
    setPlaylistIncludeTracks(!empty);
    setPlaylistMode(empty || !playlists.length ? "new" : "existing");
    setPlaylistDestinations(
      playlistTargetHint && playlists.some((p) => p.id === playlistTargetHint)
        ? [playlistTargetHint]
        : [],
    );
    setPlaylistName("");
    onOpenComposer();
  }
  async function savePlaylist(e: FormEvent) {
    e.preventDefault();
    const name = playlistName.trim();
    if (!name || playlistWriteBusy.current) return;
    playlistWriteBusy.current = true;
    setPlaylistSaving(true);
    const list: Playlist = {
      id: crypto.randomUUID(),
      name,
      order:
        Math.max(
          -1,
          ...playlistsRef.current.map((playlist) => playlist.order ?? 0),
        ) + 1,
      trackIds: playlistIncludeTracks
        ? playlistCandidates.map((t) => t.id)
        : [],
    };
    try {
      await storage.savePlaylist(list);
      setPlaylists((old) => [...old, list]);
      setPlaylistName("");
      closeModal();
      changeView(list.id);
      notify(
        list.trackIds.length
          ? `${list.trackIds.length}곡을 “${name}”에 저장했어요.`
          : `“${name}”을 만들었어요. 음악은 원하는 때에 담아 보세요.`,
      );
    } catch {
      notify("플레이리스트를 저장하지 못했습니다. 저장 공간을 확인해 주세요.");
    } finally {
      playlistWriteBusy.current = false;
      setPlaylistSaving(false);
    }
  }
  async function addToPlaylists() {
    if (
      playlistWriteBusy.current ||
      !playlistCandidates.length ||
      !playlistDestinations.length
    )
      return;
    playlistWriteBusy.current = true;
    setPlaylistSaving(true);
    try {
      let added = 0;
      for (const id of playlistDestinations) {
        const result = await storage.addToPlaylist(
          id,
          playlistCandidates.map((t) => t.id),
        );
        setPlaylists((old) =>
          old.map((p) => (p.id === id ? result.playlist : p)),
        );
        added += result.changedCount;
      }
      closeModal();
      setSelectedTrackIds([]);
      setPlaylistTargetHint(undefined);
      notify(
        added
          ? `${playlistDestinations.length}개 플레이리스트에 음악을 담았어요. 중복 곡은 제외했어요.`
          : "선택한 음악이 이미 담겨 있어요.",
      );
    } catch (error) {
      notify(
        error instanceof AppError && error.code === "playlist-not-found"
          ? error.message
          : "일부 목록에 저장하지 못했습니다. 완료된 목록은 유지되니 다시 시도해 주세요.",
      );
    } finally {
      playlistWriteBusy.current = false;
      setPlaylistSaving(false);
    }
  }
  async function removeFromCurrentPlaylist(ids: string[]) {
    if (!selectedPlaylist || playlistWriteBusy.current) return;
    playlistWriteBusy.current = true;
    try {
      const result = await storage.removeFromPlaylist(selectedPlaylist.id, ids);
      setPlaylists((old) =>
        old.map((p) => (p.id === result.playlist.id ? result.playlist : p)),
      );
      setSelectedTrackIds((old) => old.filter((id) => !ids.includes(id)));
      notify(
        `${result.changedCount}곡을 이 플레이리스트에서 뺐어요. 음악은 라이브러리에 남아 있어요.`,
      );
    } catch {
      notify("목록에서 곡을 빼지 못했습니다. 다시 시도해 주세요.");
    } finally {
      playlistWriteBusy.current = false;
    }
  }
  async function deletePlaylist() {
    if (
      !selectedPlaylist ||
      !window.confirm(
        `“${selectedPlaylist.name}” 플레이리스트를 삭제할까요? 음악은 라이브러리에 남습니다.`,
      )
    )
      return;
    try {
      await storage.deletePlaylist(selectedPlaylist.id);
      setPlaylists((old) => old.filter((p) => p.id !== selectedPlaylist.id));
      onDeleted();
    } catch {
      notify("플레이리스트를 삭제하지 못했습니다.");
    }
  }
  function openPlaylistRename(playlist: Playlist) {
    setRenamingPlaylistId(playlist.id);
    setRenameValue(playlist.name);
    onOpenRename();
  }
  async function renamePlaylist(event: FormEvent) {
    event.preventDefault();
    if (!renamingPlaylistId || !renameValue.trim() || playlistWriteBusy.current)
      return;
    playlistWriteBusy.current = true;
    setPlaylistSaving(true);
    try {
      const { playlist } = await storage.renamePlaylist(
        renamingPlaylistId,
        renameValue,
      );
      setPlaylists((old) =>
        old.map((previous) =>
          previous.id === playlist.id ? playlist : previous,
        ),
      );
      closeModal();
      notify("플레이리스트 이름을 변경했어요.");
    } catch {
      notify("이름을 변경하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      playlistWriteBusy.current = false;
      setPlaylistSaving(false);
    }
  }
  async function persistPlaylistMove(
    id: string,
    targetId: string,
    after: boolean,
  ) {
    if (playlistWriteBusy.current) return;
    const previous = playlistsRef.current;
    const next = movePlaylist(previous, id, targetId, after);
    if (
      next.map((playlist) => playlist.id).join() ===
      previous.map((playlist) => playlist.id).join()
    )
      return;
    playlistWriteBusy.current = true;
    playlistsRef.current = next;
    setPlaylists(next);
    try {
      const saved = await storage.savePlaylistOrder(
        next.map((playlist) => playlist.id),
      );
      playlistsRef.current = saved;
      setPlaylists(saved);
      notify("플레이리스트 순서를 저장했어요.");
    } catch {
      playlistsRef.current = previous;
      setPlaylists(previous);
      notify("순서를 저장하지 못해 이전 순서로 되돌렸어요.");
    } finally {
      playlistWriteBusy.current = false;
    }
  }
  return {
    renameValue,
    setRenameValue,
    playlistName,
    setPlaylistName,
    playlistMode,
    setPlaylistMode,
    playlistIncludeTracks,
    setPlaylistIncludeTracks,
    playlistDestinations,
    setPlaylistDestinations,
    playlistSaving,
    playlistWriteBusy,
    playlistTargetHint,
    setPlaylistTargetHint,
    playlistCandidates,
    openPlaylistComposer,
    savePlaylist,
    addToPlaylists,
    removeFromCurrentPlaylist,
    deletePlaylist,
    openPlaylistRename,
    renamePlaylist,
    persistPlaylistMove,
  };
}
