export function storageErrorName(error: unknown): string {
  return error && typeof error === "object" && "name" in error && typeof error.name === "string" ? error.name : "Error";
}
export function isStorageQuotaError(error: unknown): boolean {
  return storageErrorName(error) === "QuotaExceededError";
}
export function storageErrorMessage(error: unknown): string {
  const name = storageErrorName(error);
  if (name === "QuotaExceededError") return "브라우저 저장 공간이 부족해 저장하지 못했어요 (QuotaExceededError). mytunes 알아보기에서 사용량과 남은 용량을 확인해 주세요.";
  if (name === "DataCloneError") return "파일 참조 또는 곡 정보를 브라우저에 저장하지 못했어요 (DataCloneError). 같은 폴더를 다시 연결해 주세요.";
  if (name === "NotAllowedError" || name === "SecurityError") return `브라우저가 저장소 또는 파일 참조 접근을 허용하지 않았어요 (${name}). 사이트 권한과 폴더 접근 권한을 확인해 주세요.`;
  if (name === "ConstraintError") return "이미 저장된 곡 또는 파일 참조와 충돌해 저장하지 못했어요 (ConstraintError). 목록을 새로고침한 뒤 다시 시도해 주세요.";
  const detail = error instanceof Error ? error.message : "원인을 확인하지 못했습니다.";
  return `저장하지 못했어요 (${name}): ${detail}`;
}
