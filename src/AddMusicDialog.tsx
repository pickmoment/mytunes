import { useEffect, useRef, useState } from "react";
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
  const linkFile = useRef<HTMLInputElement>(null);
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
            음악 파일 · Dropbox · YouTube URL<span>필수</span>
            <input
              type="url"
              required
              placeholder="https://www.youtube.com/watch?v=…"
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
              placeholder="비워 두면 제목을 자동으로 가져와요"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
            />
          </label>
          <div className="info-callout">
            <Info size={17} />
            <p>
              YouTube 영상, Dropbox 공유 링크 또는 MP3 등의 직접 파일 링크를 넣어 주세요.
              Dropbox는 파일 주소로 자동 변환하고 곡 정보·커버·내장 가사를 읽어요.
              BPM 태그가 없으면 이 기기에서 자동 분석합니다.
              YouTube의 제목·채널명·썸네일을 자동으로 가져와요.
              영상으로 재생하며 파형·자동 BPM 분석·내장 가사는 지원하지 않아요.
              비공개·연령 제한·외부 재생 제한 영상은 앱에서 재생되지 않을 수 있어요.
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
          <input ref={linkFile} type="file" accept=".json,application/json" aria-label="링크 목록 파일" hidden onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importer.importLinkFile(file);
          }} />
          <button type="button" className="secondary full-width link-import-button" disabled={!!busy} onClick={() => linkFile.current?.click()}><Upload size={16} />링크 목록(JSON) 가져오기</button>
        </form>
      )}
      <div className="dialog-privacy">
        <span className="status-dot" />
        파일과 목록은 이 브라우저에 저장돼요. YouTube 정보 조회·재생 시 YouTube에 연결합니다.
      </div>
    </Dialog>
  );
}
