import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { Columns3 } from "lucide-react";
import { Dialog } from "./ui";
import { trackColumns, type useTrackColumns } from "./useTrackColumns";

export default function TrackColumnSettings({
  hiddenColumns, toggleColumn, resetColumns, storageError,
}: ReturnType<typeof useTrackColumns>) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" className="secondary column-settings-trigger"
      aria-label="컬럼 설정" title="컬럼 설정"
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Columns3 size={15} aria-hidden="true" />
    </button>
    {open && createPortal(<Dialog title="음악 목록 컬럼 설정" close={close}>
      <p className="dialog-description">목록에 표시할 정보를 선택하세요. 곡 정보와 선택·작업 버튼은 항상 표시됩니다.</p>
      <fieldset className="column-options">
        <legend className="sr-only">표시할 컬럼</legend>
        {trackColumns.map(column => <label key={column.id}>
          <input type="checkbox" checked={!hiddenColumns.includes(column.id)}
            onChange={() => toggleColumn(column.id)} />
          {column.label}
        </label>)}
      </fieldset>
      <button type="button" className="secondary" onClick={resetColumns}>모두 표시</button>
      <p className="dialog-description" role="status">{storageError
        ? "현재 화면에 적용했어요. 설정을 저장할 수 없어요."
        : "선택은 즉시 적용되고 다음 방문에도 기억합니다. 좁은 화면에서는 일부 보조 컬럼이 자동으로 숨겨집니다."}</p>
    </Dialog>, document.body)}
  </>;
}
