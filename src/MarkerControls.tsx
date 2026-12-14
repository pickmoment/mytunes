import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Flag, MapPinPlus, Pencil, Search, Trash2, X } from "lucide-react";
import type { Track } from "./types";
import { adjacentMarker, markerTime, markerTitleSearch, MAX_MARKERS, trackMarkers } from "./markers";
import "./markers.css";

export default function MarkerControls({ track, position, getPosition, onSeek, onMove, onAdd, onDelete, onRename }: {
  track?: Track;
  position: number;
  getPosition: () => number | null;
  onSeek: (time: number) => void;
  onMove: (direction: -1 | 1) => void;
  onAdd: (id: string, time: number) => Promise<boolean>;
  onDelete: (id: string, markerId: string) => Promise<boolean>;
  onRename: (id: string, markerId: string, title: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const mutating = saving || deletingId !== null || renaming;
  const [message, setMessage] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const markers = trackMarkers(track);
  const matchesTitle = markerTitleSearch(query);
  const visibleMarkers = markers.filter(marker => matchesTitle(marker.title));
  useEffect(() => {
    if (!open) { setEditingId(null); setQuery(""); return; }
    ref.current?.querySelector<HTMLButtonElement>(".marker-popover button:not(:disabled)")?.focus();
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if (editingId && !renaming) {
      const input = ref.current?.querySelector<HTMLInputElement>(".marker-rename-input");
      input?.focus(); input?.select();
    }
  }, [editingId, renaming]);
  async function rename(markerId: string) {
    if (!track || busy.current) return;
    busy.current = true; setRenaming(true); setMessage("");
    try {
      if (await onRename(track.id, markerId, name)) {
        ref.current?.querySelector<HTMLButtonElement>(".speed-heading button")?.focus();
        setEditingId(null); setMessage("마커 이름을 저장했어요.");
      } else setMessage("이름을 저장하지 못했어요. 다시 시도해 주세요.");
    } catch { setMessage("이름을 저장하지 못했어요. 다시 시도해 주세요."); }
    finally { busy.current = false; setRenaming(false); }
  }
  async function add() {
    const time = getPosition();
    if (!track || time === null || busy.current) return;
    busy.current = true; setSaving(true); setMessage("");
    try {
      const added = await onAdd(track.id, time);
      if (added) setQuery("");
      setMessage(added ? "현재 위치에 마커를 추가했어요." : "추가하지 못했어요. 같은 시점의 마커나 저장 상태를 확인해 주세요.");
    }
    catch { setMessage("마커를 추가하지 못했어요. 다시 시도해 주세요."); }
    finally { busy.current = false; setSaving(false); }
  }
  async function remove(markerId: string) {
    if (!track || busy.current) return;
    // Keep keyboard focus inside the popup when the deleted row disappears.
    ref.current?.querySelector<HTMLButtonElement>(".speed-heading button")?.focus();
    busy.current = true; setDeletingId(markerId); setMessage("");
    try { setMessage(await onDelete(track.id, markerId) ? "마커를 삭제했어요." : "삭제하지 못했어요. 다시 시도해 주세요."); }
    catch { setMessage("마커를 삭제하지 못했어요. 다시 시도해 주세요."); }
    finally { busy.current = false; setDeletingId(null); }
  }
  return <div className="marker-control" ref={ref} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (event.key === "Escape") { event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
  }}>
    <button ref={trigger} type="button" className={`speed-trigger marker-trigger ${open ? "is-adjusted" : ""}`} aria-label={`마커, ${markers.length}개`} title="마커 추가 · 이동 · 관리" aria-haspopup="dialog" aria-expanded={open} disabled={!track} onClick={() => setOpen(value => !value)}><Flag size={13} /></button>
    {open && track && <div className="speed-popover marker-popover" role="dialog" aria-label="곡 마커">
      <div className="speed-heading"><strong>기억해 둔 순간 <small>{markers.length}</small></strong><button type="button" aria-label="마커 닫기" onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={15} /></button></div>
      <div className="marker-navigation" role="group" aria-label="마커 도구">
        <button type="button" aria-label="이전 마커" title="이전 마커 · Z" disabled={!adjacentMarker(markers, position, -1)} onClick={() => onMove(-1)}><ChevronLeft size={13} />이전</button>
        <button type="button" aria-label="다음 마커" title="다음 마커 · X" disabled={!adjacentMarker(markers, position, 1)} onClick={() => onMove(1)}>다음<ChevronRight size={13} /></button>
        <button type="button" className="marker-add" aria-label="현재 위치에 마커 추가" title="현재 위치에 마커 추가 · M" disabled={mutating || markers.length >= MAX_MARKERS} onClick={() => void add()}><MapPinPlus size={13} />현재 위치 추가</button>
      </div>
      {markers.length > 0 && <label className="search-box marker-search"><Search size={14} aria-hidden="true" />
        <input type="search" aria-label="마커 이름 검색" placeholder="마커 이름 검색" value={query} onChange={event => setQuery(event.target.value)} />
      </label>}
      {visibleMarkers.length > 0 && <ul className="marker-list">{visibleMarkers.map(marker => <li key={marker.id}>
        {editingId === marker.id ? <form className="marker-rename-form" onSubmit={event => { event.preventDefault(); void rename(marker.id); }} onKeyDown={event => {
          if (event.key === "Escape") { event.stopPropagation(); if (!renaming) { setEditingId(null); ref.current?.querySelector<HTMLButtonElement>(".speed-heading button")?.focus(); } }
        }}>
          <span>{markerTime(marker.time)}</span>
          <input className="marker-rename-input" aria-label={`${markerTime(marker.time)} 마커 이름`} placeholder="이름(선택)" maxLength={100} value={name} disabled={renaming} onChange={event => setName(event.target.value)} />
          <button type="submit" className="marker-action" aria-label="마커 이름 저장" title="저장" disabled={renaming}><Check size={13} /></button>
          <button type="button" className="marker-action" aria-label="마커 이름 수정 취소" title="취소" disabled={renaming} onClick={() => { setEditingId(null); ref.current?.querySelector<HTMLButtonElement>(".speed-heading button")?.focus(); }}><X size={13} /></button>
        </form> : <>
          <button type="button" className="marker-seek" onClick={() => onSeek(marker.time)}><span>{markerTime(marker.time)}</span><strong>{marker.title || "이름 없는 마커"}</strong></button>
          <button type="button" className="marker-action" aria-label={`${markerTime(marker.time)}${marker.title ? ` ${marker.title}` : ""} 마커 이름 수정`} title="이름 수정" disabled={mutating} onClick={() => { setName(marker.title ?? ""); setEditingId(marker.id); setMessage(""); }}><Pencil size={13} /></button>
          <button type="button" className="marker-action marker-delete" aria-label={`${markerTime(marker.time)}${marker.title ? ` ${marker.title}` : ""} 마커 삭제`} title="마커 삭제" disabled={mutating} aria-busy={deletingId === marker.id} onClick={() => void remove(marker.id)}><Trash2 size={13} /></button>
        </>}
      </li>)}</ul>}
      {!markers.length && <p className="marker-empty">다시 듣고 싶은 순간을 남겨 보세요.</p>}
      {markers.length > 0 && !visibleMarkers.length && <p className="marker-empty" role="status">일치하는 마커가 없어요.</p>}
      {message && <p role="status">{message}</p>}
    </div>}
  </div>;
}
