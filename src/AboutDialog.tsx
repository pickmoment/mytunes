import { useEffect, useState } from "react";
import { Activity, FolderOpen, Link2 } from "lucide-react";
import { Dialog } from "./ui";
import { storage } from "./storage";
import { storageErrorMessage } from "./storage-errors";

function bytesLabel(bytes: number) {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export default function AboutDialog({ open, closeModal, getSavedPositionCount, clearPlaybackPositions }: {
  open: boolean;
  closeModal: () => void;
  getSavedPositionCount: () => number;
  clearPlaybackPositions: () => number;
}) {
  const [storageUsage, setStorageUsage] = useState("");
  const [details, setDetails] = useState<Awaited<ReturnType<typeof storage.usage>>>();
  const [refresh, setRefresh] = useState(0);
  const [compacting, setCompacting] = useState(false);
  const [storageMessage, setStorageMessage] = useState("");
  const [positionCount, setPositionCount] = useState(0);
  const [confirmPositions, setConfirmPositions] = useState(false);
  useEffect(() => {
    setConfirmPositions(false);
    if (open) setPositionCount(getSavedPositionCount());
  }, [open, getSavedPositionCount]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    navigator.storage?.estimate().then((estimate) => {
      if (active) setStorageUsage(estimate.quota
        ? `${bytesLabel(estimate.usage || 0)} 사용 · 예상 한도 ${bytesLabel(estimate.quota)} · 남은 공간 약 ${bytesLabel(Math.max(0, estimate.quota - (estimate.usage || 0)))}`
        : `${bytesLabel(estimate.usage || 0)} 사용 중`);
    }).catch(() => { });
    storage.usage().then(value => { if (active) setDetails(value); }).catch(error => { if (active) setStorageMessage(storageErrorMessage(error)); });
    return () => { active = false; };
  }, [open, refresh]);
  if (!open) return null;
  return (
    <Dialog
      title="내 음악을 위한 작은 공간"
      eyebrow="HELLO, MYTUNES"
      close={closeModal}
    >
      <p className="dialog-description">
        mytunes는 백엔드나 계정 없이 동작하는 음악 라이브러리입니다. 로컬
        파일 추가로 가져온 음원과 곡 정보·플레이리스트는 브라우저의 IndexedDB에 저장됩니다. 폴더 연결을 선택하면 음원을 복사하지 않고 기기의 원본 파일을 읽습니다.
      </p>
      <div className="about-feature">
        <FolderOpen size={20} />
        <div>
          <strong>다시 와도, 그대로</strong>
          <p>
            같은 브라우저와 주소로 접속하면 음악을 다시 만날 수 있어요.
            브라우저 데이터 삭제·시크릿 모드 종료 시에는 음악도 사라질 수
            있으니 원본 파일은 보관해 주세요.
          </p>
        </div>
      </div>
      <div className="about-feature">
        <Activity size={20} />
        <div>
          <strong>나만의 리듬 찾기</strong>
          <p>
            BPM은 40–240 범위의 파일 태그를 우선 사용하고, 태그가 없거나
            비정상 범위이면 최대 2분의 음악을 직접 분석합니다. ≈ 표시는
            추정값이며, 실제 템포와 다를 수 있어 직접 편집할 수 있어요.
            100MB 초과 파일은 자동 분석을 생략합니다.
          </p>
        </div>
      </div>
      <div className="about-feature">
        <Link2 size={20} />
        <div>
          <strong>링크는 음악 서버에서 직접</strong>
          <p>
            음악 링크는 재생할 때 인터넷 연결과 유효한 주소가 필요합니다.
            CORS를 허용한 서버만 태그 분석을 지원합니다.
            YouTube 링크는 영상 플레이어로 재생하며 YouTube에 연결합니다.
            YouTube 영상의 파형·자동 BPM 분석·내장 가사는 지원하지 않습니다.
          </p>
        </div>
      </div>
      <details className="font-credits">
        <summary>사용한 글꼴과 라이선스</summary>
        <p>
          SUIT · SUNN / Manrope · Manrope Project Authors / DM Sans · DM
          Sans Project Authors
        </p>
        <a
          href={`${import.meta.env.BASE_URL}fonts/NOTICE.txt`}
          target="_blank"
          rel="noreferrer"
        >
          글꼴 출처 및 라이선스 보기
        </a>
      </details>
      <div className="storage-details">
        <strong>브라우저 저장 공간</strong>
        {storageUsage && <p>{storageUsage}</p>}
        {details && <>
          <p>저장된 음원 원본 {details.savedAudioCount}곡 · {bytesLabel(details.audioBytes)}</p>
          <p>폴더로 연결한 곡 {details.linkedAudioCount}곡 · 음원 원본 복사 없음</p>
        </>}
        <small>사용량·한도는 같은 사이트 주소의 다른 앱 데이터도 포함한 브라우저 추정치예요. 폴더 연결도 커버·가사 등 곡 정보는 저장합니다.</small>
        <button className="secondary" disabled={compacting} onClick={async () => {
          setCompacting(true);
          setStorageMessage("");
          try {
            const count = await storage.compactTrackMedia();
            setStorageMessage(count ? `${count}곡의 중복 커버·가사를 정리했어요. 원본 음원과 곡 정보는 유지됩니다.` : "정리할 중복 커버·가사가 없어요.");
            setRefresh(value => value + 1);
          } catch (error) { setStorageMessage(storageErrorMessage(error)); }
          finally { setCompacting(false); }
        }}>{compacting ? "중복 데이터 정리 중" : "중복 데이터 정리"}</button>
        <div className="position-cleanup">
          <p>저장된 재생 위치 {positionCount}개</p>
          <small>곡별 이어 듣기 위치와 마지막 재생 위치를 지웁니다. 현재 재생은 유지하며, 다시 재생을 시작하면 위치를 새로 기억해요.</small>
          {confirmPositions ? <div role="group" aria-label="재생 위치 정리 확인">
            <p>저장된 재생 위치를 모두 지울까요?</p>
            <div className="dialog-actions">
              <button type="button" className="secondary" onClick={() => setConfirmPositions(false)}>취소</button>
              <button type="button" className="secondary" onClick={() => {
                try {
                  const count = clearPlaybackPositions();
                  setPositionCount(getSavedPositionCount());
                  setConfirmPositions(false);
                  setStorageMessage(`${count}개 항목의 재생 위치를 지웠어요. 음악·영상 목록과 재생 기록은 유지됩니다.`);
                  setRefresh(value => value + 1);
                } catch (error) { setStorageMessage(storageErrorMessage(error)); }
              }}>모두 지우기</button>
            </div>
          </div> : <button type="button" className="secondary" disabled={!positionCount || compacting} onClick={() => setConfirmPositions(true)}>재생 위치 정리</button>}
        </div>
        {storageMessage && <p role="status">{storageMessage}</p>}
      </div>
      <div className="storage-usage">
        <span className="status-dot" />
        로컬 라이브러리{details && <span>{details.trackCount}곡</span>}
      </div>
    </Dialog>
  );
}
