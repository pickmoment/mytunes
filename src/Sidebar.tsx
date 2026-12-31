import { useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  AudioLines,
  ChevronRight,
  GripVertical,
  Heart,
  History,
  EyeOff,
  Info,
  Library,
  ListMusic,
  Pencil,
  Plus,
  Palette,
  Youtube,
} from "lucide-react";
import { IconButton } from "./ui";
import type { Playlist, Track } from "./types";

type PlaylistDrag = {
  id: string;
  targetId: string;
  after: boolean;
  pointerId: number;
  startY: number;
  moved: boolean;
};

interface SidebarProps {
  open: boolean;
  view: string;
  tracks: Track[];
  playlists: Playlist[];
  ready: boolean;
  recentCount: number;
  mutationBusy: RefObject<boolean>;
  changeView: (view: string) => void;
  onCreatePlaylist: () => void;
  openPlaylistRename: (playlist: Playlist) => void;
  persistPlaylistMove: (
    id: string,
    targetId: string,
    after: boolean,
  ) => Promise<void>;
  onAbout: () => void;
  themeName: string;
  onAppearance: () => void;
}
export default function Sidebar({
  open,
  view,
  tracks,
  playlists,
  ready,
  recentCount,
  mutationBusy,
  changeView,
  onCreatePlaylist,
  openPlaylistRename,
  persistPlaylistMove,
  onAbout,
  themeName,
  onAppearance,
}: SidebarProps) {
  const [playlistDrag, setPlaylistDrag] = useState<PlaylistDrag | null>(null);
  const playlistDragRef = useRef<PlaylistDrag | null>(null);
  const playlistNavRef = useRef<HTMLDivElement>(null);
  const activePlaylistRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = activePlaylistRef.current;
    if (!row) return;
    const reveal = () => row.scrollIntoView({ block: "nearest" });
    reveal();
    window.addEventListener("resize", reveal);
    return () => window.removeEventListener("resize", reveal);
  }, [view, open]);

  function beginPlaylistDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    id: string,
  ) {
    if (event.button !== 0 || mutationBusy.current) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const drag: PlaylistDrag = {
      id,
      targetId: id,
      after: false,
      pointerId: event.pointerId,
      startY: event.clientY,
      moved: false,
    };
    playlistDragRef.current = drag;
    setPlaylistDrag(drag);
  }
  function movePlaylistDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = playlistDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved = drag.moved || Math.abs(event.clientY - drag.startY) > 4;
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-playlist-id]");
    const rect = target?.getBoundingClientRect();
    const next = {
      ...drag,
      moved,
      targetId: target?.dataset.playlistId ?? "",
      after: rect ? event.clientY > rect.top + rect.height / 2 : false,
    };
    playlistDragRef.current = next;
    setPlaylistDrag(next);
    const nav = playlistNavRef.current;
    if (nav) {
      const bounds = nav.getBoundingClientRect();
      if (event.clientY < bounds.top + 25) nav.scrollTop -= 10;
      else if (event.clientY > bounds.bottom - 25) nav.scrollTop += 10;
    }
  }
  function endPlaylistDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    cancelled = false,
  ) {
    const drag = playlistDragRef.current;
    playlistDragRef.current = null;
    setPlaylistDrag(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (!cancelled && drag?.moved && drag.targetId)
      void persistPlaylistMove(drag.id, drag.targetId, drag.after);
  }
  return (
    <aside id="library-sidebar" className={`sidebar ${open ? "open" : ""}`}>
      <a
        className="brand"
        href="#"
        onClick={(e) => {
          e.preventDefault();
          changeView("library");
        }}
      >
        <span className="brand-icon">
          <AudioLines size={24} strokeWidth={2.5} />
        </span>
        mytunes<span className="brand-dot">.</span>
      </a>
      <div className="workspace-label">YOUR MUSIC, YOUR SPACE</div>
      <div className="nav-label">라이브러리</div>
      <nav aria-label="음악 라이브러리">
        <button
          className={`nav-item ${view === "library" ? "active" : ""}`}
          onClick={() => changeView("library")}
        >
          <Library size={19} />
          <span>모든 음악</span>
          <span className="nav-count">{tracks.filter(track => !track.hidden).length}</span>
        </button>
        <button
          className={`nav-item ${view === "favorites" ? "active" : ""}`}
          onClick={() => changeView("favorites")}
        >
          <Heart size={19} />
          <span>좋아하는 음악</span>
          <span className="nav-count">
            {tracks.filter((t) => t.favorite && !t.hidden).length}
          </span>
        </button>
        <button
          className={`nav-item ${view === "recent" ? "active" : ""}`}
          onClick={() => changeView("recent")}
        >
          <History size={19} />
          <span>최근 재생</span>
          <span className="nav-count">{recentCount}</span>
        </button>
        <button className={`nav-item ${view === "hidden" ? "active" : ""}`} onClick={() => changeView("hidden")}><EyeOff size={19} /><span>숨긴 음악</span><span className="nav-count">{tracks.filter(track => track.hidden).length}</span></button>
        <button className={`nav-item ${view === "channels" ? "active" : ""}`} onClick={() => changeView("channels")}><Youtube size={19} /><span>관심 채널</span></button>
      </nav>
      <div className="nav-label playlist-label">
        플레이리스트
        <IconButton
          label="새 플레이리스트 만들기"
          disabled={!ready}
          onClick={() => onCreatePlaylist()}
        >
          <Plus size={16} />
        </IconButton>
      </div>
      <div
        ref={playlistNavRef}
        className="playlist-nav"
        tabIndex={0}
        role="region"
        aria-label="저장한 플레이리스트"
      >
        {playlists.length ? (
          playlists.map((p) => (
            <div
              key={p.id}
              ref={view === p.id ? activePlaylistRef : null}
              data-playlist-id={p.id}
              className={`playlist-nav-row ${view === p.id ? "active" : ""} ${playlistDrag?.id === p.id && playlistDrag.moved ? "is-dragging" : ""} ${playlistDrag?.moved && playlistDrag.targetId === p.id && playlistDrag.id !== p.id ? (playlistDrag.after ? "drop-after" : "drop-before") : ""}`}
            >
              <button
                className="playlist-drag-handle"
                aria-label={`${p.name} 순서 변경`}
                title="드래그하여 순서 변경 · Alt+↑/↓"
                onPointerDown={(event) => beginPlaylistDrag(event, p.id)}
                onPointerMove={movePlaylistDrag}
                onPointerUp={endPlaylistDrag}
                onPointerCancel={(event) => endPlaylistDrag(event, true)}
                onKeyDown={(event) => {
                  if (
                    !event.altKey ||
                    !["ArrowUp", "ArrowDown"].includes(event.key)
                  )
                    return;
                  event.preventDefault();
                  const index = playlists.findIndex(
                    (playlist) => playlist.id === p.id,
                  );
                  const direction = event.key === "ArrowDown" ? 1 : -1;
                  const target = playlists[index + direction];
                  if (target)
                    void persistPlaylistMove(p.id, target.id, direction > 0);
                }}
              >
                <GripVertical size={15} />
              </button>
              <button
                className={`nav-item ${view === p.id ? "active" : ""}`}
                onClick={() => changeView(p.id)}
                title={p.name}
              >
                <ListMusic size={16} />
                <span>{p.name}</span>
                <span className="nav-count">
                  {
                    p.trackIds.filter((id) =>
                      tracks.some((track) => track.id === id && !track.hidden),
                    ).length
                  }
                </span>
              </button>
              <IconButton
                label={`${p.name} 이름 수정`}
                className="playlist-rename"
                onClick={() => openPlaylistRename(p)}
              >
                <Pencil size={13} />
              </IconButton>
            </div>
          ))
        ) : (
          <div className="playlist-hint">
            마음에 드는 흐름을
            <br />
            플레이리스트로 담아 보세요.
          </div>
        )}
      </div>
      <div className="sidebar-bottom">
        <button
          className="sidebar-appearance"
          onClick={onAppearance}
          aria-label={`디자인 설정, 현재 ${themeName} 테마`}
        >
          <Palette size={16} />
          <span>디자인 설정<small>{themeName}</small></span>
          <ChevronRight size={15} />
        </button>
        <div className="local-note">
          <span className="status-dot" />
          오직 이 브라우저에 저장<div>내 음악은 내 공간에.</div>
        </div>
        <button className="about-button" onClick={() => onAbout()}>
          <Info size={16} />
          mytunes 알아보기
          <ChevronRight size={15} />
        </button>
      </div>
    </aside>
  );
}
