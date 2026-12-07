import { useMemo, useState } from "react";
import type { Filters, Playlist, Sort, SortDirection, Track } from "./types";
import { defaultSortDirection, emptyFilters, filterTracks } from "./library";
import { getRecentTracks } from "./listening-history";
import { normalizeTags } from "./tags";

export function useLibraryView(
  tracks: Track[],
  tracksById: ReadonlyMap<string, Track>,
  playlists: Playlist[],
) {
  const [view, setView] = useState("library");
  const [filters, setFilters] = useState<Filters>({ ...emptyFilters });
  const [sort, setSortValue] = useState<Sort>("added");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  function setSort(nextSort: Sort) {
    if (nextSort !== sort) {
      setSortValue(nextSort);
      setSortDirection(defaultSortDirection(nextSort));
    }
  }
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [showFilters, setShowFilters] = useState(false);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const selectedIds = useMemo(() => new Set(selectedTrackIds), [selectedTrackIds]);
  const selectedPlaylist = playlists.find((p) => p.id === view);
  const visibleTracks = useMemo(() => tracks.filter(track => !track.hidden), [tracks]);
  const hiddenTracks = useMemo(() => tracks.filter(track => track.hidden), [tracks]);
  const recentTracks = useMemo(() => getRecentTracks(visibleTracks), [visibleTracks]);
  const baseTracks = useMemo(
    () =>
      view === "hidden"
        ? hiddenTracks
        : view === "recent"
        ? recentTracks
        : view === "favorites"
          ? visibleTracks.filter((t) => t.favorite)
          : selectedPlaylist
            ? selectedPlaylist.trackIds
                .map((id) => tracksById.get(id))
                .filter((t): t is Track => !!t && !t.hidden)
            : visibleTracks,
    [visibleTracks, hiddenTracks, tracksById, view, selectedPlaylist, recentTracks],
  );
  const results = useMemo(
    () => filterTracks(baseTracks, filters, sort, sortDirection),
    [baseTracks, filters, sort, sortDirection],
  );
  const availableTags = useMemo(
    () =>
      normalizeTags([
        ...baseTracks.flatMap((track) => track.tags ?? []),
        ...filters.tags,
      ]).sort((a, b) => a.localeCompare(b, "ko")),
    [baseTracks, filters.tags],
  );
  const selectedTracks = (view === "hidden" ? hiddenTracks : visibleTracks).filter((t) => selectedIds.has(t.id));
  const allVisibleSelected =
    results.length > 0 && results.every((t) => selectedIds.has(t.id));
  const activeFilters = [
    filters.genre,
    filters.source,
    filters.minBpm || filters.maxBpm,
    filters.unknownBpm,
    filters.tags.length,
  ].filter(Boolean).length;
  const title =
    view === "hidden"
      ? "숨긴 음악"
      : view === "recent"
      ? "최근 재생"
      : view === "favorites"
        ? "좋아하는 음악"
        : selectedPlaylist?.name || "모든 음악";
  const visibleIds = useMemo(() => new Set(results.map((track) => track.id)), [results]);
  const hasHiddenSelection = selectedTracks.some((track) => !visibleIds.has(track.id));
  function toggleTrackSelection(id: string) {
    setSelectedTrackIds((old) =>
      old.includes(id) ? old.filter((value) => value !== id) : [...old, id],
    );
  }
  function toggleVisibleSelection() {
    setSelectedTrackIds((old) =>
      allVisibleSelected
        ? old.filter((id) => !visibleIds.has(id))
        : [...new Set([...old, ...visibleIds])],
    );
  }
  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((old) => ({ ...old, [key]: value }));
  }
  function changeView(nextView: string) {
    setView(nextView);
    const nextSort = nextView === "recent" ? "played" : "added";
    setSortValue(nextSort);
    setSortDirection(defaultSortDirection(nextSort));
    setFilters({ ...emptyFilters });
    setSelectedTrackIds([]);
  }
  function resetFilters(keepQuery = false) {
    setFilters((previous) => ({ ...emptyFilters, query: keepQuery ? previous.query : "" }));
  }
  return {
    view, setView, changeView, filters, updateFilter, resetFilters, sort, setSort,
    sortDirection, setSortDirection,
    layout, setLayout, showFilters, setShowFilters, selectedTrackIds, setSelectedTrackIds,
    selectedPlaylist, recentTracks, visibleTracks, hiddenTracks, baseTracks, results, availableTags,
    selectedTracks, allVisibleSelected, hasHiddenSelection, activeFilters, title,
    toggleTrackSelection, toggleVisibleSelection,
  };
}
export type LibraryView = ReturnType<typeof useLibraryView>;
