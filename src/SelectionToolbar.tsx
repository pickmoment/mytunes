import { ListPlus, Minus, RefreshCw, Tag } from "lucide-react";

interface SelectionToolbarProps {
  layout: "list" | "grid";
  selectedCount: number;
  hasResults: boolean;
  allVisibleSelected: boolean;
  hasHiddenSelection: boolean;
  inPlaylist: boolean;
  inRecent: boolean;
  historySaving: boolean;
  toggleVisibleSelection: () => void;
  onAddToPlaylist: () => void;
  onRemoveFromPlaylist: () => void;
  onRemoveRecent: () => void;
  onResetPlayCounts: () => void;
  onEditTags: () => void;
  onClearSelection: () => void;
}
export default function SelectionToolbar({
  layout, selectedCount, hasResults, allVisibleSelected, hasHiddenSelection,
  inPlaylist, inRecent, historySaving, toggleVisibleSelection, onAddToPlaylist,
  onRemoveFromPlaylist, onRemoveRecent, onResetPlayCounts, onEditTags, onClearSelection,
}: SelectionToolbarProps) {
  return (
    <>
      {(selectedCount > 0 || (layout === "grid" && hasResults)) && (
        <div className="selection-toolbar" aria-label="음악 선택 작업">
          {layout === "grid" && (
            <label className="select-visible">
              <input type="checkbox" checked={allVisibleSelected}
                onChange={toggleVisibleSelection} aria-label="현재 결과 전체 선택" />
              전체 선택
            </label>
          )}
          {selectedCount > 0 && (
            <>
              <strong>{selectedCount}곡 선택</strong>
              {hasHiddenSelection && (
                <span className="hidden-selection-note">다른 검색 결과의 선택 포함</span>
              )}
              <button onClick={onAddToPlaylist}>
                <ListPlus size={15} />플레이리스트에 추가
              </button>
              {inPlaylist && (
                <button onClick={onRemoveFromPlaylist}><Minus size={14} />이 목록에서 빼기</button>
              )}
              {inRecent && (
                <button disabled={historySaving} onClick={onRemoveRecent}>
                  <Minus size={14} />최근 재생에서 제거
                </button>
              )}
              <button disabled={historySaving} onClick={onResetPlayCounts}>
                <RefreshCw size={14} />재생횟수 초기화
              </button>
              <button onClick={onEditTags}><Tag size={14} />태그 편집</button>
              <button className="clear-selection" onClick={onClearSelection}>선택 해제</button>
            </>
          )}
        </div>
      )}
    </>
  );
}
