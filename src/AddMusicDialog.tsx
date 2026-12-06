import { useEffect, useState } from "react";
import { FolderOpen, Info, Link2, LoaderCircle, Plus, Sparkles, Upload } from "lucide-react";
import { Dialog } from "./ui";
import type { useLibraryImport } from "./useLibraryImport";

interface AddMusicDialogProps {
  open: boolean;
  initialTab: "file" | "url";
  importer: ReturnType<typeof useLibraryImport>;
  onChooseFile: () => void;
  closeModal: () => void;
}

export default function AddMusicDialog({
  open,
  importer,
  initialTab,
  onChooseFile,
  closeModal,
}: AddMusicDialogProps) {
  const [addTab, setAddTab] = useState<"file" | "url">("file");
  const { busy, importUrl, urlInput, setUrlInput, urlTitle, setUrlTitle, urlError, setUrlError } = importer;
  useEffect(() => { if (open) setAddTab(initialTab); }, [open, initialTab]);
  if (!open) return null;
  return (
    <Dialog
      title="새로운 음악을 만나 보세요"
      eyebrow="GROW YOUR COLLECTION"
      close={closeModal}
    >
      <p className="dialog-description">
        좋아하는 음악을 나만의 라이브러리에 담아 보세요.
      </p>
      <div className="tab-bar">
        <button
          className={addTab === "file" ? "active" : ""}
          onClick={() => setAddTab("file")}
        >
          <FolderOpen size={16} />
          로컬 파일
        </button>
        <button
          className={addTab === "url" ? "active" : ""}
          onClick={() => setAddTab("url")}
        >
          <Link2 size={16} />
          음악 링크
        </button>
      </div>
      {addTab === "file" ? (
        <>
          <button
            className="upload-zone"
            onClick={onChooseFile}
            disabled={!!busy}
          >
            <span>
              <Upload size={25} />
            </span>
            <strong>음악 파일을 여기에 놓아 주세요</strong>
            <p>또는 클릭해서 파일 선택</p>
            <small>
              MP3 · FLAC · WAV · M4A · OGG 등 · 여러 파일 선택 가능
            </small>
          </button>
          <div className="info-callout">
            <Sparkles size={17} />
            <p>
              곡 정보와 앨범 아트를 자동으로 읽어요.
              <br />
              BPM 태그가 없으면 이 기기에서 리듬을 분석합니다.
            </p>
          </div>
        </>
      ) : (
        <form onSubmit={(e) => void importUrl(e)}>
          <label className="form-label">
            음악 파일 URL<span>필수</span>
            <input
              type="url"
              required
              placeholder="https://example.com/music.mp3"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setUrlError("");
              }}
            />
          </label>
          <label className="form-label">
            곡 제목 <span>선택</span>
            <input
              placeholder="비워 두면 파일 정보를 사용해요"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
            />
          </label>
          <div className="info-callout">
            <Info size={17} />
            <p>
              MP3 등의 직접 파일 링크를 넣어 주세요. YouTube·Spotify
              페이지는 지원하지 않아요. 서버의 CORS 정책에 따라 정보
              분석이나 재생이 제한될 수 있어요.
            </p>
          </div>
          {urlError && (
            <p className="form-error" role="alert">
              {urlError}
            </p>
          )}
          <button className="primary full-width" disabled={!!busy}>
            {busy ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Plus size={17} />
            )}
            음악 링크 추가
          </button>
        </form>
      )}
      <div className="dialog-privacy">
        <span className="status-dot" />
        계정 없이, 업로드 없이. 음악은 이 브라우저에만.
      </div>
    </Dialog>
  );
}
