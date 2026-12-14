import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Bookmark, Check, ChevronDown, Copy, ExternalLink, KeyRound, LayoutGrid, ListMusic, Menu, Play, Plus, RefreshCw, Search, Settings2, Share2, Shuffle, Trash2, Youtube } from "lucide-react";
import { channelIdentity, channelVideoTrack, loadYouTubeChannels, parseYouTubeChannel, readChannelUploads, saveYouTubeChannels } from "./youtube-channels";
import type { ChannelVideo, YouTubeChannel } from "./youtube-channels";
import { loadSavedChannelVideos, saveChannelVideos } from "./saved-channel-videos";
import { Dialog, IconButton } from "./ui";
import type { Sort, SortDirection, Track } from "./types";
import TrackCollection from "./TrackCollection";
import SortMenu from "./SortMenu";
import type { SortOption } from "./SortMenu";
import { defaultSortDirection } from "./library";
import "./youtube-channels.css";

const KEY = "mytunes-youtube-api-key";
const COLLAPSED_KEY = "mytunes-channel-list-collapsed";
const ChannelShareDialog = lazy(() => import("./ChannelShareDialog"));
const channelSortOptions: SortOption[] = [
  { value: "added", asc: "오래된 공개순", desc: "최신 공개순" },
  { value: "title", asc: "제목 가나다순", desc: "제목 역순" },
  { value: "artist", asc: "채널명 가나다순", desc: "채널명 역순" },
];
function readKey() { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } }
export default function YouTubeChannels({ onMenu, menuOpen, onTracksChange, onResultsChange, tracksById, layout, setLayout, currentId, playing, startTrack, playResults, searchRef, fullscreenControl, notify }: {
  onMenu: () => void;
  menuOpen?: boolean;
  onTracksChange: (tracks: Track[]) => void;
  onResultsChange: (tracks: Track[]) => void;
  tracksById: ReadonlyMap<string, Track>;
  layout: "list" | "grid";
  setLayout: (layout: "list" | "grid") => void;
  currentId?: string;
  playing: boolean;
  startTrack: (id: string, ids?: string[]) => Promise<void>;
  playResults: (shuffle?: boolean) => void;
  searchRef?: RefObject<HTMLInputElement | null>;
  fullscreenControl?: ReactNode;
  notify: (message: string) => void;
}) {
  const [initial] = useState(() => {
    try { return { channels: loadYouTubeChannels(), error: "" }; }
    catch { return { channels: [] as YouTubeChannel[], error: "저장한 채널을 읽지 못했어요. 브라우저 저장소를 확인하고 새로고침해 주세요." }; }
  });
  const [channels, setChannels] = useState(initial.channels);
  const [initialSaved] = useState(() => {
    try { return { videos: loadSavedChannelVideos(), error: "" }; }
    catch { return { videos: [] as ChannelVideo[], error: "저장한 영상을 읽지 못했어요. 브라우저 저장소를 확인하고 새로고침해 주세요." }; }
  });
  const [savedVideos, setSavedVideos] = useState(initialSaved.videos);
  const [savedError, setSavedError] = useState(initialSaved.error);
  const [savedOnly, setSavedOnly] = useState(false);
  const channelsRef = useRef(channels);
  const [apiKey, setApiKey] = useState(readKey);
  const [keyOpen, setKeyOpen] = useState(false);
  const closeKeySettings = useCallback(() => setKeyOpen(false), []);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("added");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [input, setInput] = useState("");
  const [channelSelection, setChannelSelection] = useState<string[] | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const closeChannelShare = useCallback(() => setShareOpen(false), []);
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderError, setOrderError] = useState("");
  const closeChannelOrder = useCallback(() => setOrderOpen(false), []);
  const [channelsCollapsed, setChannelsCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSED_KEY) === "true"; } catch { return false; }
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState(initial.error);
  const closeChannelAdd = useCallback(() => { setAddOpen(false); setError(""); }, []);
  const [notice, setNotice] = useState("");
  const [refreshComplete, setRefreshComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const selectedChannels = useMemo(() => channels.filter(channel => channelSelection === null || channelSelection.includes(channel.url)), [channels, channelSelection]);
  const allChannelsSelected = channels.length > 0 && selectedChannels.length === channels.length;
  function toggleChannel(url: string) {
    setChannelSelection(previous => {
      const selected = previous ?? channelsRef.current.map(channel => channel.url);
      return selected.includes(url) ? selected.filter(value => value !== url) : [...selected, url];
    });
  }
  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (!refreshComplete) return;
    const timer = setTimeout(() => setRefreshComplete(false), 2500);
    return () => clearTimeout(timer);
  }, [refreshComplete]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);
  async function copyVideoLink(url?: string) {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      notify("영상 링크를 복사했어요.");
    } catch {
      notify("영상 링크를 복사하지 못했어요.");
    }
  }
  function persist(next: YouTubeChannel[]) {
    saveYouTubeChannels(next);
    channelsRef.current = next;
    setChannels(next);
  }
  function moveChannel(url: string, direction: -1 | 1) {
    if (operation.current) return;
    const next = [...channelsRef.current];
    const index = next.findIndex(channel => channel.url === url);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    try { persist(next); setOrderError(""); }
    catch { setOrderError("채널 순서를 저장하지 못했어요. 브라우저 저장 공간과 권한을 확인해 주세요."); }
  }
  async function update(add: boolean) {
    if (operation.current || initial.error) return;
    setError(""); setNotice(""); setRefreshComplete(false);
    let candidates = channelsRef.current.filter(channel => channelSelection === null || channelSelection.includes(channel.url));
    if (!add && !candidates.length) return;
    try {
      if (!apiKey.trim()) { setKeyOpen(true); throw new Error("YouTube Data API 키를 먼저 입력해 주세요."); }
      if (add) {
        const parsed = parseYouTubeChannel(input);
        if (candidates.some(channel => channelIdentity(channel) === channelIdentity(parsed))) throw new Error("이미 등록한 채널이에요.");
        candidates = [parsed];
      }
    } catch (error) { setError(error instanceof Error ? error.message : "채널 주소를 확인해 주세요."); return; }
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    let failures = 0;
    let failureMessage = "";
    try {
      // Limit simultaneous requests and retain the last successful feed on a partial failure.
      const updated: YouTubeChannel[] = [];
      for (let index = 0; index < candidates.length; index += 4) {
        const results = await Promise.allSettled(candidates.slice(index, index + 4).map(channel =>
          readChannelUploads(channel, apiKey, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))));
        if (controller.signal.aborted) return;
        for (const result of results) {
          if (result.status === "fulfilled") updated.push(result.value.channel);
          else {
            failures++;
            failureMessage = result.reason instanceof Error && result.reason.name !== "TimeoutError" ? result.reason.message : "채널 조회 시간이 초과됐어요. 다시 시도해 주세요.";
          }
        }
      }
      if (add && updated[0]) {
        const channel = updated[0];
        if (channelsRef.current.some(item => item.channelId === channel.channelId || channelIdentity(item) === channelIdentity(channel)))
          throw new Error("이미 등록한 채널이에요.");
        persist([...channelsRef.current, channel]);
        setInput("");
        setAddOpen(false);
        setChannelSelection(previous => previous === null ? null : [...new Set([...previous, channel.url])]);
        setNotice(`${channel.name} 채널을 등록했어요.`);
      } else if (!add) {
        const byUrl = new Map(updated.map(channel => [channel.url, channel]));
        if (updated.length) persist(channelsRef.current.map(channel => byUrl.get(channel.url) || channel));
        if (!failures) setRefreshComplete(true);
      }
      if (failures) setError(`${failures}개 채널을 확인하지 못했어요. ${failureMessage} 기존 목록은 유지됩니다.`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "채널 목록을 저장하지 못했어요. 브라우저 저장 공간과 권한을 확인해 주세요.");
    } finally {
      if (operation.current === controller) { operation.current = null; setBusy(false); }
    }
  }
  const videos = useMemo(() => {
    const seen = new Set<string>();
    return selectedChannels.flatMap(channel => channel.videos || [])
      .sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0))
      .filter(video => { if (seen.has(video.id)) return false; seen.add(video.id); return true; });
  }, [selectedChannels]);
  const allVideosById = useMemo(() => new Map([...savedVideos, ...channels.flatMap(channel => channel.videos || [])].map(video => [`youtube-channel:${video.id}`, video])), [savedVideos, channels]);
  const allTracks = useMemo(() => [...allVideosById.values()].map(channelVideoTrack), [allVideosById]);
  const recentVideoCount = useMemo(() => new Set(channels.flatMap(channel => (channel.videos || []).map(video => video.id))).size, [channels]);
  const savedIds = useMemo(() => new Set(savedVideos.map(video => `youtube-channel:${video.id}`)), [savedVideos]);
  function changeSaved(ids: string[], remove: boolean) {
    if (initialSaved.error) return;
    const next = new Map(savedVideos.map(video => [`youtube-channel:${video.id}`, video]));
    for (const id of ids) {
      if (remove) next.delete(id);
      else { const video = allVideosById.get(id); if (video) next.set(id, video); }
    }
    const value = [...next.values()];
    try { saveChannelVideos(value); setSavedVideos(value); setSavedError(""); }
    catch { setSavedError("영상을 저장하지 못했어요. 브라우저 저장 공간과 권한을 확인해 주세요."); }
  }
  const videoResults = useMemo(() => {
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const filterAndSort = (items: ChannelVideo[]) => items.map(channelVideoTrack)
      .filter(track => terms.every(term => `${track.title} ${track.artist}`.toLocaleLowerCase().includes(term)))
      .sort((a, b) => {
      // Unknown publication dates stay at the end in either direction.
      if (sort === "added" && (!a.addedAt || !b.addedAt)) return a.addedAt ? -1 : b.addedAt ? 1 : 0;
      const comparison = sort === "added" ? a.addedAt - b.addedAt
        : (sort === "title" ? a.title : a.artist).localeCompare(sort === "title" ? b.title : b.artist, "ko", { numeric: true, sensitivity: "base" });
      return comparison * (sortDirection === "asc" ? 1 : -1);
    });
    return { recent: filterAndSort(videos), saved: filterAndSort(savedVideos) };
  }, [videos, savedVideos, query, sort, sortDirection]);
  const results = savedOnly ? videoResults.saved : videoResults.recent;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectableTracksById = useMemo(() => new Map(allTracks.map(track => [track.id, track])), [allTracks]);
  const selectedTracks = selectedIds.map(id => selectableTracksById.get(id)).filter((track): track is Track => !!track);
  const allSelectedSaved = selectedTracks.length > 0 && selectedTracks.every(track => savedIds.has(track.id));
  const allVisibleSelected = results.length > 0 && results.every(track => selectedSet.has(track.id));
  const hasHiddenSelection = selectedTracks.some(track => !results.some(result => result.id === track.id));
  useEffect(() => {
    const available = new Set(allTracks.map(track => track.id));
    setSelectedIds(previous => previous.filter(id => available.has(id)));
  }, [allTracks]);
  function toggleTrackSelection(id: string) {
    setSelectedIds(previous => previous.includes(id) ? previous.filter(selected => selected !== id) : [...previous, id]);
  }
  function toggleVisibleSelection() {
    const visible = new Set(results.map(track => track.id));
    setSelectedIds(previous => allVisibleSelected ? previous.filter(id => !visible.has(id)) : [...new Set([...previous, ...visible])]);
  }
  useEffect(() => onTracksChange(allTracks), [allTracks, onTracksChange]);
  useEffect(() => onResultsChange(results), [results, onResultsChange]);
  return <section className="channel-section" aria-label="YouTube 관심 채널">
    <div className="library-intro channel-heading">
      <IconButton label="메뉴 열기" className="mobile-menu" aria-expanded={!!menuOpen} aria-controls="library-sidebar" onClick={onMenu}><Menu size={21} /></IconButton>
      <span className="intro-mark" aria-hidden="true"><Youtube size={20} /></span>
      <div className="intro-copy">
        <span className="intro-eyebrow">YOUR CHANNELS</span>
        <h1>관심 채널<span>.</span></h1>
        <div className="intro-metrics" role="group" aria-label="관심 채널 요약">
          <span><Youtube size={12} />채널 <strong>{channels.length}</strong>개</span>
          <span><ListMusic size={12} />영상 <strong>{recentVideoCount}</strong>개</span>
          <span><Bookmark size={12} />저장 <strong>{savedVideos.length}</strong>개</span>
        </div>
      </div>
      <div className="channel-heading-actions">
        <div className="channel-list-tools" role="group" aria-label="채널 관리">
          <IconButton label="YouTube API 설정" disabled={busy} onClick={() => { setError(""); setNotice(""); setKeyOpen(true); }}><Settings2 size={18} /></IconButton>
          <button className="secondary channel-refresh" aria-label="새로고침" title={`선택한 ${selectedChannels.length}개 채널 새로고침`} aria-busy={busy} disabled={busy || !selectedChannels.length || !!initial.error} onClick={() => void update(false)}>{refreshComplete ? <Check size={15} /> : <RefreshCw size={15} className={busy ? "spin" : ""} />}<span>{refreshComplete ? "확인 완료" : "새로고침"}</span></button>
        </div>
        <button className="primary add-main" disabled={busy || !!initial.error} onClick={() => { setError(""); setNotice(""); setAddOpen(true); }}><Plus size={16} />채널 등록</button>
      </div>
    </div>
    {error && !keyOpen && !addOpen && <p role="alert" className="form-error">{error}</p>}
    {!keyOpen && <p role="status" className={notice ? "channel-notice" : "sr-only"}>{busy ? "채널의 최근 업로드를 확인하고 있어요…" : notice || (refreshComplete ? "최근 업로드를 확인했어요." : "")}</p>}
    {savedError && <p role="alert" className="form-error">{savedError}</p>}
    {!!channels.length && <div className="channel-list-heading">
      <button type="button" className="channel-list-toggle" aria-label={channelsCollapsed ? "채널 목록 펼치기" : "채널 목록 접기"} aria-expanded={!channelsCollapsed} aria-controls="channel-filter-list" onClick={() => {
        const collapsed = !channelsCollapsed;
        setChannelsCollapsed(collapsed);
        try { localStorage.setItem(COLLAPSED_KEY, String(collapsed)); } catch { /* Keep the toggle usable without storage. */ }
      }}><ChevronDown size={14} /><span>등록한 채널</span><span>{selectedChannels.length}/{channels.length}개 선택</span></button>
      <div className="channel-actions">
        {channels.length > 1 && <button type="button" disabled={busy || !!initial.error} onClick={() => { setOrderError(""); setOrderOpen(true); }}><ArrowUpDown size={13} />순서 변경</button>}
        <button type="button" aria-label="관심 채널 공유" disabled={!selectedChannels.length || busy || !!initial.error} onClick={() => setShareOpen(true)}><Share2 size={13} />채널 공유</button>
      </div>
    </div>}
    {!!channels.length && <div id="channel-filter-list" className="channel-filters" aria-label="등록한 채널" hidden={channelsCollapsed}>
      <button aria-label="전체 채널 선택" aria-pressed={allChannelsSelected ? true : selectedChannels.length ? "mixed" : false} className={allChannelsSelected ? "active" : ""} onClick={() => setChannelSelection(allChannelsSelected ? [] : null)}>전체 채널 <span>{selectedChannels.length}/{channels.length}</span></button>
      {channels.map(channel => <div className="channel-chip" key={channel.url}>
        <button className={selectedChannels.includes(channel) ? "active" : ""} aria-pressed={selectedChannels.includes(channel)} title={channel.checkedAt ? `마지막 확인: ${new Date(channel.checkedAt).toLocaleString("ko-KR")}` : undefined} onClick={() => toggleChannel(channel.url)}>{channel.name}</button>
        <a href={channel.url} target="_blank" rel="noreferrer" aria-label={`${channel.name} YouTube에서 열기`}><ExternalLink size={13} /></a>
        <IconButton label={`${channel.name} 구독 해제`} disabled={busy || !!initial.error} onClick={() => {
          try {
            persist(channelsRef.current.filter(item => item.url !== channel.url));
            setChannelSelection(previous => previous === null ? null : previous.filter(url => url !== channel.url));
            setError(""); setNotice(`${channel.name} 채널 등록을 해제했어요.`);
          } catch { setError("채널 해제를 저장하지 못했어요. 브라우저 저장소를 확인해 주세요."); }
        }}><Trash2 size={13} /></IconButton>
      </div>)}
    </div>}
    <div className="channel-results">
      <div className="channel-result-tabs" role="tablist" aria-label="영상 목록 보기" onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? false : event.key === "End" ? true : !savedOnly;
        setSavedOnly(next);
        event.currentTarget.querySelector<HTMLButtonElement>(next ? "#channel-saved-tab" : "#channel-recent-tab")?.focus();
      }}>
        <button type="button" role="tab" id="channel-recent-tab" aria-selected={!savedOnly} aria-controls="channel-video-results" tabIndex={savedOnly ? -1 : 0} onClick={() => setSavedOnly(false)}>최근 업로드 <span>{videoResults.recent.length}</span></button>
        <button type="button" role="tab" id="channel-saved-tab" aria-selected={savedOnly} aria-controls="channel-video-results" tabIndex={savedOnly ? 0 : -1} onClick={() => setSavedOnly(true)}>저장한 영상 <span>{videoResults.saved.length}</span></button>
      </div>
      <div className="collection-view-controls">
        <div className="view-toggle">
          <IconButton label="목록으로 보기" aria-pressed={layout === "list"} className={layout === "list" ? "selected" : ""} onClick={() => setLayout("list")}><ListMusic size={17} /></IconButton>
          <IconButton label="격자로 보기" aria-pressed={layout === "grid"} className={layout === "grid" ? "selected" : ""} onClick={() => setLayout("grid")}><LayoutGrid size={16} /></IconButton>
        </div>
        {fullscreenControl}
      </div>
    </div>
    <div id="channel-video-results" role="tabpanel" aria-labelledby={savedOnly ? "channel-saved-tab" : "channel-recent-tab"}>
    <div className="channel-toolbar">
      <label className="search-box"><Search size={16} /><input ref={searchRef} aria-label="채널 영상 검색" placeholder="영상 제목, 채널 검색" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <SortMenu value={sort} direction={sortDirection} options={channelSortOptions} labelPrefix="영상 정렬" listLabel="영상 정렬 순서"
        onChange={next => { if (next !== sort) { setSort(next); setSortDirection(defaultSortDirection(next)); } }}
        onDirectionChange={() => setSortDirection(previous => previous === "asc" ? "desc" : "asc")} />
    </div>
    <div className="result-toolbar"><div className="selection-toolbar selection-toolbar-inline" aria-label="영상 선택 작업">
      {layout === "grid" && <label className="select-visible"><input type="checkbox" aria-label="현재 결과 전체 선택" checked={allVisibleSelected} disabled={!results.length} ref={element => { if (element) element.indeterminate = !allVisibleSelected && results.some(track => selectedSet.has(track.id)); }} onChange={toggleVisibleSelection} />전체 선택</label>}
      {!!selectedTracks.length && <>
        <strong>{selectedTracks.length}개 선택</strong>
        {hasHiddenSelection && <span className="hidden-selection-note">다른 검색 결과의 선택 포함</span>}
        <button className="selection-primary" onClick={() => { const ids = selectedTracks.map(track => track.id); void startTrack(ids[0], ids); }}><Play size={14} fill="currentColor" />선택 영상 재생</button>
        <button disabled={!!initialSaved.error} onClick={() => changeSaved(selectedIds, allSelectedSaved)}><Bookmark size={14} fill={allSelectedSaved ? "currentColor" : "none"} />{allSelectedSaved ? "선택 영상 저장 해제" : "선택 영상 저장"}</button>
        <button className="clear-selection" onClick={() => setSelectedIds([])}>선택 해제</button>
      </>}
      {!selectedTracks.length && <><button disabled={!results.length} onClick={() => playResults()}><Play size={13} fill="currentColor" />전체 재생</button><IconButton label="검색 결과 셔플 재생" disabled={!results.length} onClick={() => playResults(true)}><Shuffle size={16} /></IconButton></>}
    </div><span className="result-summary">{results.length}개 영상</span></div>
    {!results.length && savedOnly ? <div className="empty-state"><Bookmark size={36} /><h3>{query ? "검색한 영상이 없어요" : "저장한 영상이 없어요"}</h3><p>{query ? "검색어를 바꿔 보세요." : "최근 업로드의 북마크 버튼으로 다시 보고 싶은 영상을 저장하세요."}</p></div> :
      !results.length ? <div className="empty-state"><Youtube size={36} /><h3>{channels.length && !selectedChannels.length ? "채널을 선택해 주세요" : query ? "검색한 영상이 없어요" : channels.length ? "아직 표시할 영상이 없어요" : "자주 찾는 채널을 모아 보세요"}</h3><p>{channels.length && !selectedChannels.length ? "채널 버튼을 눌러 하나 이상 선택해 주세요." : query ? "검색어나 채널 선택을 바꿔 보세요." : channels.length ? "공개 업로드가 있는지 확인하거나 새로고침해 주세요." : "채널 주소를 등록하면 최근 업로드가 이곳에 모여요."}</p>{!apiKey && <button className="secondary" onClick={() => setKeyOpen(true)}><KeyRound size={16} />API 키 설정</button>}</div> :
      <TrackCollection readOnly layout={layout} results={results.map(track => tracksById.get(track.id) || track)} currentId={currentId} playing={playing} startTrack={startTrack} selectedTrackIds={selectedIds} allVisibleSelected={allVisibleSelected} toggleTrackSelection={toggleTrackSelection} toggleVisibleSelection={toggleVisibleSelection}
        renderReadOnlyAction={track => <>
          <IconButton label={`${track.title} ${savedIds.has(track.id) ? "저장 해제" : "영상 저장"}`} title={savedIds.has(track.id) ? "저장 해제" : "영상 저장"} aria-pressed={savedIds.has(track.id)} className="channel-save-button" disabled={!!initialSaved.error} onClick={() => changeSaved([track.id], savedIds.has(track.id))}><Bookmark size={15} fill={savedIds.has(track.id) ? "currentColor" : "none"} /></IconButton>
          {track.url && <IconButton label={`${track.title} 영상 링크 복사`} title="영상 링크 복사" onClick={() => void copyVideoLink(track.url)}><Copy size={15} /></IconButton>}
        </>} />}
    </div>
    {addOpen && <Dialog title="관심 채널 등록" eyebrow="ADD CHANNEL" className="channel-add-dialog" close={closeChannelAdd} closeDisabled={busy} inactive={keyOpen}>
      <form className="channel-add" onSubmit={event => { event.preventDefault(); void update(true); }}>
        <label className="form-label">YouTube 채널 주소<input value={input} disabled={busy} placeholder="https://www.youtube.com/@채널 또는 @핸들" required onChange={event => { setInput(event.target.value); setError(""); }} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={closeChannelAdd}>취소</button><button className="primary" disabled={busy}>{busy ? <RefreshCw size={14} className="spin" /> : <Plus size={14} />}{busy ? "등록 중…" : "채널 등록"}</button></div>
      </form>
    </Dialog>}
    {keyOpen && <Dialog title="YouTube API 설정" eyebrow="CHANNEL SETTINGS" className="channel-key-dialog" close={closeKeySettings}>
      <label className="form-label">YouTube Data API v3 키
        <input type="password" autoComplete="off" spellCheck={false} disabled={busy} value={apiKey} placeholder="API 키 입력" onChange={event => {
          const value = event.target.value;
          setApiKey(value); setError(""); setNotice("");
          try { if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY); }
          catch { setNotice("API 키는 현재 화면에서만 사용합니다. 브라우저 저장소에 보관하지 못했어요."); }
        }} />
      </label>
      <p>키는 이 브라우저에 저장해 다음 방문에도 사용하고 Google에 직접 전송합니다. 채널·영상 목록도 이 브라우저에 저장해요.</p>
      <p><a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">Google Cloud에서 YouTube Data API v3 활성화 <ExternalLink size={12} /></a> 후 사용자 인증 정보에서 API 키를 만드세요. 키에 현재 사이트의 HTTP 리퍼러 제한과 YouTube Data API v3 제한을 설정해 주세요.</p>
      <button className="secondary" disabled={!apiKey || busy} onClick={() => {
        try { localStorage.removeItem(KEY); setApiKey(""); setKeyOpen(true); setError(""); setNotice("저장한 API 키를 지웠어요."); }
        catch { setError("저장한 API 키를 지우지 못했어요. 브라우저 저장소 권한을 확인해 주세요."); }
      }}>저장한 키 지우기</button>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </Dialog>}
    {orderOpen && <Dialog title="채널 순서 변경" eyebrow="CHANNEL ORDER" close={closeChannelOrder} className="channel-order-dialog">
      <p>위·아래 버튼으로 순서를 바꾸세요. 변경한 순서는 자동으로 저장돼요.</p>
      <ol className="channel-order-list">{channels.map((channel, index) => <li key={channel.url}>
        <span className="channel-order-number" aria-hidden="true">{index + 1}</span>
        <span className="channel-order-name" title={channel.name}>{channel.name}</span>
        <IconButton label={`${channel.name} 위로 이동`} disabled={busy || index === 0} onClick={() => moveChannel(channel.url, -1)}><ArrowUp size={14} /></IconButton>
        <IconButton label={`${channel.name} 아래로 이동`} disabled={busy || index === channels.length - 1} onClick={() => moveChannel(channel.url, 1)}><ArrowDown size={14} /></IconButton>
      </li>)}</ol>
      {orderError && <p className="form-error" role="alert">{orderError}</p>}
      <div className="dialog-actions"><button className="secondary" onClick={closeChannelOrder}>닫기</button></div>
    </Dialog>}
    {shareOpen && <Suspense fallback={null}><ChannelShareDialog mode="send" channels={selectedChannels} close={closeChannelShare} /></Suspense>}
  </section>;
}
