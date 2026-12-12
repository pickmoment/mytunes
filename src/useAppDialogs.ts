import { useCallback, useEffect, useState } from "react";
import type { Track } from "./types";

type Modal = "add" | "playlist" | "about" | "theme" | "rename-playlist" | "tags" | "export-links";
type AppDialog = { kind: Modal } | { kind: "edit"; track: Track } | { kind: "share" | "share-channels"; hash: string } | null;

function sharedDialog(): AppDialog {
  const hash = window.location.hash;
  if (new URLSearchParams(hash.slice(1)).has("channels")) return { kind: "share-channels", hash };
  return new URLSearchParams(hash.slice(1)).has("share") ? { kind: "share", hash } : null;
}

export function useAppDialogs() {
  const [dialog, setDialog] = useState<AppDialog>(sharedDialog);
  useEffect(() => {
    const receive = () => {
      const shared = sharedDialog();
      setDialog(previous => shared ?? (previous?.kind === "share" || previous?.kind === "share-channels" ? null : previous));
    };
    window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);
  const setModal = useCallback((kind: Modal) => setDialog({ kind }), []);
  const setEditing = useCallback((track: Track) => setDialog({ kind: "edit", track }), []);
  const closeModal = useCallback(() => setDialog(previous =>
    previous?.kind === "edit" || previous?.kind === "share" || previous?.kind === "share-channels" ? previous : null), []);
  const closeEdit = useCallback(() => setDialog(previous => previous?.kind === "edit" ? null : previous), []);
  const closeDeletedTrack = useCallback((ids: Set<string>) => setDialog(previous =>
    previous?.kind === "edit" && ids.has(previous.track.id) ? null : previous), []);
  const closeShared = useCallback(() => {
    setDialog(previous => previous?.kind === "share" ? null : previous);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    hash.delete("share");
    history.replaceState(null, "", window.location.pathname + window.location.search + (hash.size ? `#${hash}` : ""));
  }, []);
  const closeSharedChannels = useCallback(() => {
    setDialog(previous => previous?.kind === "share-channels" ? null : previous);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    hash.delete("channels");
    history.replaceState(null, "", window.location.pathname + window.location.search + (hash.size ? `#${hash}` : ""));
  }, []);
  return {
    modal: dialog?.kind === "edit" || dialog?.kind === "share" || dialog?.kind === "share-channels" ? null : dialog?.kind ?? null,
    editing: dialog?.kind === "edit" ? dialog.track : null,
    sharedHash: dialog?.kind === "share" ? dialog.hash : null,
    sharedChannelsHash: dialog?.kind === "share-channels" ? dialog.hash : null,
    setModal, setEditing, closeModal, closeEdit, closeShared, closeSharedChannels, closeDeletedTrack,
  };
}
