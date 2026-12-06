import { Check, ListMusic, ListPlus, LoaderCircle, Plus } from "lucide-react";
import { Cover, Dialog } from "./ui";
import { formatTime } from "./library";
import type { Playlist, Track } from "./types";
import type { usePlaylistManager } from "./usePlaylistManager";

interface PlaylistComposerDialogProps {
  open: boolean;
  manager: ReturnType<typeof usePlaylistManager>;
  playlists: Playlist[];
  tracksById: ReadonlyMap<string, Track>;
  closeModal: () => void;
}

export default function PlaylistComposerDialog({
  open,
  manager,
  playlists,
  tracksById,
  closeModal,
}: PlaylistComposerDialogProps) {
  const { playlistName, setPlaylistName, playlistMode, setPlaylistMode, playlistIncludeTracks, setPlaylistIncludeTracks, playlistDestinations, setPlaylistDestinations, playlistSaving, playlistCandidates, savePlaylist, addToPlaylists } = manager;
  if (!open) return null;
  return (
    <Dialog
      title={
        playlistMode === "new"
          ? "새로운 흐름을 만들어 보세요"
          : "어떤 플레이리스트에 담을까요?"
      }
      eyebrow="MAKE IT YOURS"
      close={closeModal}
    >
      <p className="dialog-description">
        {playlistCandidates.length
          ? `${playlistCandidates.length}곡을 기존 목록에 더하거나, 새 플레이리스트로 시작하세요.`
          : "이름부터 정하고, 좋아하는 곡은 천천히 모아도 좋아요."}
      </p>
      <div className="tab-bar">
        <button
          className={playlistMode === "existing" ? "active" : ""}
          disabled={
            !playlists.length ||
            !playlistCandidates.length ||
            playlistSaving
          }
          onClick={() => setPlaylistMode("existing")}
        >
          <ListMusic size={15} />
          기존 목록에 추가
        </button>
        <button
          className={playlistMode === "new" ? "active" : ""}
          disabled={playlistSaving}
          onClick={() => setPlaylistMode("new")}
        >
          <Plus size={15} />
          새로 만들기
        </button>
      </div>
      {playlistMode === "existing" ? (
        <>
          <div
            className="destination-list"
            role="group"
            aria-label="음악을 담을 플레이리스트"
          >
            {playlists.map((list) => {
              const pendingCount = playlistCandidates.filter(
                (track) => !list.trackIds.includes(track.id),
              ).length;
              const alreadyAdded = pendingCount === 0;
              return (
                <label
                  className={`destination-option ${alreadyAdded ? "already-added" : ""}`}
                  key={list.id}
                >
                  <input
                    type="checkbox"
                    checked={playlistDestinations.includes(list.id)}
                    disabled={alreadyAdded || playlistSaving}
                    onChange={() =>
                      setPlaylistDestinations((old) =>
                        old.includes(list.id)
                          ? old.filter((id) => id !== list.id)
                          : [...old, list.id],
                      )
                    }
                    aria-label={`${list.name}에 추가`}
                  />
                  <span className="destination-icon">
                    <ListMusic size={20} />
                  </span>
                  <span className="destination-name">
                    <strong>{list.name}</strong>
                    <small>
                      {
                        list.trackIds.filter((id) =>
                          tracksById.has(id),
                        ).length
                      }
                      곡
                    </small>
                  </span>
                  <span className="destination-status">
                    {alreadyAdded ? (
                      <>
                        <Check size={12} />
                        이미 담김
                      </>
                    ) : (
                      `${pendingCount}곡 추가 가능`
                    )}
                  </span>
                </label>
              );
            })}
          </div>
          <p className="composer-hint">
            여러 플레이리스트에 한 번에 담을 수 있어요. 중복 곡은
            제외합니다.
          </p>
          <button
            className="primary full-width"
            disabled={
              !playlistDestinations.length ||
              playlistSaving ||
              !playlistCandidates.length
            }
            onClick={() => void addToPlaylists()}
          >
            {playlistSaving ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <ListPlus size={16} />
            )}{" "}
            {playlistDestinations.length
              ? `${playlistDestinations.length}개 목록에 추가`
              : "담을 플레이리스트를 선택하세요"}
          </button>
        </>
      ) : (
        <form onSubmit={(event) => void savePlaylist(event)}>
          <label className="form-label">
            플레이리스트 이름
            <input
              required
              maxLength={70}
              placeholder="예: 비 오는 날, 창가에서"
              value={playlistName}
              onChange={(event) => setPlaylistName(event.target.value)}
              disabled={playlistSaving}
            />
          </label>
          {playlistCandidates.length > 0 ? (
            <label className="include-tracks">
              <input
                type="checkbox"
                checked={playlistIncludeTracks}
                onChange={(event) =>
                  setPlaylistIncludeTracks(event.target.checked)
                }
                disabled={playlistSaving}
              />
              <span>
                <strong>
                  지금 고른 {playlistCandidates.length}곡도 함께 담기
                </strong>
                <small>체크를 해제하면 빈 플레이리스트로 만들어요.</small>
              </span>
            </label>
          ) : (
            <div className="empty-playlist-note">
              <ListMusic size={25} />
              <p>
                아직 비어 있어도 괜찮아요.
                <br />
                만든 뒤 곡마다 + 버튼으로 음악을 더해 보세요.
              </p>
            </div>
          )}
          {playlistIncludeTracks && playlistCandidates.length > 0 && (
            <div className="playlist-preview">
              {playlistCandidates.slice(0, 3).map((track) => (
                <div key={track.id}>
                  <Cover track={track} />
                  <span>
                    <strong>{track.title}</strong>
                    <small>{track.artist}</small>
                  </span>
                  <span>{formatTime(track.duration)}</span>
                </div>
              ))}
              {playlistCandidates.length > 3 && (
                <p>외 {playlistCandidates.length - 3}곡</p>
              )}
            </div>
          )}
          <button
            className="primary full-width"
            disabled={!playlistName.trim() || playlistSaving}
          >
            {playlistSaving ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Plus size={16} />
            )}{" "}
            {playlistIncludeTracks && playlistCandidates.length
              ? `${playlistCandidates.length}곡으로 만들기`
              : "빈 플레이리스트 만들기"}
          </button>
        </form>
      )}
    </Dialog>
  );
}
