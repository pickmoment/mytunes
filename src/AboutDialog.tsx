import { useEffect, useState } from "react";
import { Activity, FolderOpen, Link2 } from "lucide-react";
import { Dialog } from "./ui";

export default function AboutDialog({ open, closeModal }: { open: boolean; closeModal: () => void }) {
  const [storageUsage, setStorageUsage] = useState("");
  useEffect(() => {
    if (!open) return;
    let active = true;
    navigator.storage?.estimate().then((estimate) => {
      if (active) setStorageUsage(`${((estimate.usage || 0) / 1024 / 1024).toFixed(1)} MB 사용 중`);
    }).catch(() => { });
    return () => { active = false; };
  }, [open]);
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
      <div className="storage-usage">
        <span className="status-dot" />
        로컬 라이브러리{storageUsage && <span>{storageUsage}</span>}
      </div>
    </Dialog>
  );
}
