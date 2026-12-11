import { useState } from "react";
import { FolderOpen, LoaderCircle } from "lucide-react";
import { Dialog } from "./ui";
import type { LocalFileAccessError } from "./local-files";

export default function LocalFileAccessDialog({ error, onAllow, onReconnect, close }: {
  error: LocalFileAccessError;
  onAllow: () => Promise<string | undefined>;
  onReconnect: () => void;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const needsPermission = error.reason === "permission";
  return <Dialog title={needsPermission ? "음악 폴더 접근 허용" : "원본 파일을 확인해 주세요"} close={close} closeDisabled={busy}>
    <p className="dialog-description">{needsPermission
      ? "추가했던 폴더에 한 번 접근을 허용하면, 같은 폴더와 하위 폴더의 음악을 모두 재생할 수 있어요. 폴더를 다시 선택할 필요는 없어요."
      : "파일을 이동·삭제했거나 연결된 파일을 읽을 수 없어요. 원래 파일 위치를 확인한 뒤 폴더를 다시 연결해 주세요."}</p>
    <div className="info-callout local-file-access-path"><FolderOpen size={18} /><p>{error.file.directoryHandle.name}{!needsPermission && <><br />{error.file.fileHandle.name}</>}</p></div>
    {message && <p className="form-error" role="alert">{message}</p>}
    <div className="dialog-actions">
      <button className="secondary" onClick={close} disabled={busy}>나중에</button>
      {needsPermission ? <button className="primary" disabled={busy} onClick={async () => {
        setBusy(true);
        setMessage("");
        try { setMessage(await onAllow() ?? ""); }
        finally { setBusy(false); }
      }}>{busy ? <LoaderCircle size={16} className="spin" /> : <FolderOpen size={16} />}폴더 접근 허용</button>
        : <button className="primary" onClick={onReconnect}><FolderOpen size={16} />폴더 다시 연결</button>}
    </div>
  </Dialog>;
}
