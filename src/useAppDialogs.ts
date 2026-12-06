import { useCallback, useEffect, useState } from "react";
import type { Track } from "./types";

type Modal = "add" | "playlist" | "about" | "theme" | "rename-playlist" | "tags" | "export-links";
type AppDialog = { kind: Modal } | { kind: "edit"; track: Track } | { kind: "share"; hash: string } | null;

function sharedDialog(): AppDialog {
  const hash = window.location.hash;
  return new URLSearchParams(hash.slice(1)).has("share") ? { kind: "share", hash } : null;
}

export function useAppDialogs() {
  const [dialog, setDialog] = useState<AppDialog>(sharedDialog);
  useEffect(() => {
    const receive = () => {
      const shared = sharedDialog();
      setDialog(previous => shared ?? (previous?.kind === "share" ? null : previous));
    };
    window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);
  const setModal = useCallback((kind: Modal) => setDialog({ kind }), []);
  const setEditing = useCallback((track: Track) => setDialog({ kind: "edit", track }), []);
  const closeModal = useCallback(() => setDialog(previous =>
    previous?.kind === "edit" || previous?.kind === "share" ? previous : null), []);
  const closeEdit = useCallback(() => setDialog(previous => previous?.kind === "edit" ? null : previous), []);
  const closeDeletedTrack = useCallback((ids: Set<string>) => setDialog(previous =>
    previous?.kind === "edit" && ids.has(previous.track.id) ? null : previous), []);
  const closeShared = useCallback(() => {
    setDialog(previous => previous?.kind === "share" ? null : previous);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    hash.delete("share");
    history.replaceState(null, "", window.location.pathname + window.location.search + (hash.size ? `#${hash}` : ""));
  }, []);
  return {
    modal: dialog?.kind === "edit" || dialog?.kind === "share" ? null : dialog?.kind ?? null,
    editing: dialog?.kind === "edit" ? dialog.track : null,
    sharedHash: dialog?.kind === "share" ? dialog.hash : null,
    setModal, setEditing, closeModal, closeEdit, closeShared, closeDeletedTrack,
  };
}
