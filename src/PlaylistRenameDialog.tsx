import { Check, LoaderCircle } from "lucide-react";
import { Dialog } from "./ui";
import type { usePlaylistManager } from "./usePlaylistManager";

interface PlaylistRenameDialogProps {
  open: boolean;
  manager: ReturnType<typeof usePlaylistManager>;
  closeModal: () => void;
}

export default function PlaylistRenameDialog({
  open,
  manager,
  closeModal,
}: PlaylistRenameDialogProps) {
  const { renameValue, setRenameValue, playlistSaving, renamePlaylist } = manager;
  if (!open) return null;
  return (
    <Dialog
      title="플레이리스트 이름 바꾸기"
      eyebrow="A NEW NAME, SAME RHYTHM"
      close={closeModal}
    >
      <p className="dialog-description">
        담아 둔 음악과 순서는 그대로, 새로운 이름을 붙여 보세요.
      </p>
      <form onSubmit={(event) => void renamePlaylist(event)}>
        <label className="form-label">
          플레이리스트 이름
          <input
            required
            maxLength={70}
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            disabled={playlistSaving}
          />
        </label>
        <button
          className="primary full-width"
          disabled={!renameValue.trim() || playlistSaving}
        >
          {playlistSaving ? (
            <LoaderCircle size={16} className="spin" />
          ) : (
            <Check size={16} />
          )}
          이름 저장
        </button>
      </form>
    </Dialog>
  );
}
