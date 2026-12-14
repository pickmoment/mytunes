import type { RefObject } from "react";
import { Download, Search, SlidersHorizontal } from "lucide-react";
import SortMenu from "./SortMenu";
import { tagKey } from "./tags";
import type { LibraryView } from "./useLibraryView";

type LibraryToolbarProps = Pick<LibraryView,
  "filters" | "updateFilter" | "resetFilters" | "sort" | "setSort" |
  "sortDirection" | "setSortDirection" |
  "showFilters" | "setShowFilters" | "activeFilters" | "baseTracks" | "availableTags"
> & { searchRef: RefObject<HTMLInputElement | null>; onExportLinks: () => void };

export default function LibraryToolbar({
  filters, updateFilter, resetFilters, sort, setSort, sortDirection, setSortDirection, showFilters, setShowFilters,
  activeFilters, baseTracks, availableTags, searchRef, onExportLinks,
}: LibraryToolbarProps) {
  return (
    <>
      <div className="library-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            ref={searchRef}
            type="search"
            aria-label="음악 검색"
            placeholder="곡, 아티스트, 앨범, 장르, 마커 검색"
            value={filters.query}
            onChange={(e) => updateFilter("query", e.target.value)}
          />
          <kbd>⌘ K</kbd>
        </div>
        <button className="secondary export-button" aria-label="링크 음악 내보내기" title="링크 음악 내보내기" onClick={onExportLinks}><Download size={16} /><span>내보내기</span></button>
        <button
          className={`secondary filter-button ${showFilters || activeFilters ? "is-active" : ""}`}
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
        >
          <SlidersHorizontal size={16} />
          필터
          {activeFilters > 0 && (
            <span className="filter-count">{activeFilters}</span>
          )}
        </button>
        <SortMenu value={sort} onChange={setSort} direction={sortDirection}
          onDirectionChange={() => setSortDirection((previous) => previous === "asc" ? "desc" : "asc")} />
      </div>
      {showFilters && (
        <div className="filter-panel">
          <label>
            장르
            <select
              value={filters.genre}
              onChange={(e) => updateFilter("genre", e.target.value)}
            >
              <option value="">모든 장르</option>
              {[
                ...new Set(
                  baseTracks.map((t) => t.genre).filter(Boolean),
                ),
              ]
                .sort()
                .map((g) => (
                  <option key={g}>{g}</option>
                ))}
            </select>
          </label>
          <label>
            음악 소스
            <select
              value={filters.source}
              onChange={(e) => updateFilter("source", e.target.value)}
            >
              <option value="">모든 소스</option>
              <option value="local">로컬 파일</option>
              <option value="url">음악 링크</option>
              <option value="youtube">YouTube</option>
            </select>
          </label>
          <fieldset className="bpm-filter">
            <legend>BPM 범위</legend>
            <div>
              <input
                aria-label="최소 BPM"
                type="number"
                min="1"
                max="999"
                placeholder="최소"
                value={filters.minBpm}
                onChange={(e) => updateFilter("minBpm", e.target.value)}
              />
              <span>—</span>
              <input
                aria-label="최대 BPM"
                type="number"
                min="1"
                max="999"
                placeholder="최대"
                value={filters.maxBpm}
                onChange={(e) => updateFilter("maxBpm", e.target.value)}
              />
            </div>
          </fieldset>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={filters.unknownBpm}
              onChange={(e) =>
                updateFilter("unknownBpm", e.target.checked)
              }
            />
            BPM 미확인만
          </label>
          <button
            className="text-button"
            onClick={() => resetFilters(true)}
          >
            초기화
          </button>
          <fieldset className="tag-filter">
            <legend>내 태그</legend>
            {availableTags.length ? (
              <div>
                {availableTags.map((tag) => (
                  <button
                    type="button"
                    key={tagKey(tag)}
                    aria-pressed={filters.tags.some(
                      (value) => tagKey(value) === tagKey(tag),
                    )}
                    onClick={() =>
                      updateFilter(
                        "tags",
                        filters.tags.some(
                          (value) => tagKey(value) === tagKey(tag),
                        )
                          ? filters.tags.filter(
                              (value) => tagKey(value) !== tagKey(tag),
                            )
                          : [...filters.tags, tag],
                      )
                    }
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            ) : (
              <p>곡 정보에서 태그를 추가해 보세요.</p>
            )}
            <small>여러 개를 고르면 모두 포함하는 음악을 찾아요.</small>
          </fieldset>
          {filters.minBpm &&
            filters.maxBpm &&
            Number(filters.minBpm) > Number(filters.maxBpm) && (
              <p className="filter-error">
                최소 BPM은 최대 BPM보다 작아야 해요.
              </p>
            )}
        </div>
      )}
    </>
  );
}
