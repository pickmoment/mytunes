// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import AboutDialog from "./AboutDialog";
import { storage } from "./storage";
vi.mock("./storage", () => ({storage: {usage: vi.fn(), compactTrackMedia: vi.fn()}}));
it("shows the quota, copied audio and folder references, and safely compacts metadata", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const estimate = vi.fn().mockResolvedValue({usage: 1024 ** 2, quota: 10 * 1024 ** 2});
  Object.defineProperty(navigator, "storage", {configurable: true, value: {estimate}});
  vi.mocked(storage.usage).mockResolvedValue({audioBytes: 0, savedAudioCount: 0, linkedAudioCount: 50, trackCount: 50});
  vi.mocked(storage.compactTrackMedia).mockResolvedValue(30);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AboutDialog open closeModal={() => {}} getSavedPositionCount={() => 0} clearPlaybackPositions={() => 0} />));
    expect(container.textContent).toContain("남은 공간 약 9.0 MB");
    expect(container.textContent).toContain("저장된 음원 원본 0곡");
    expect(container.textContent).toContain("폴더로 연결한 곡 50곡");
    const button = [...container.querySelectorAll("button")].find(button => button.textContent === "중복 데이터 정리")!;
    await act(async () => button.click());
    expect(storage.compactTrackMedia).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("30곡의 중복 커버·가사를 정리");
    expect(estimate).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    Reflect.deleteProperty(navigator, "storage");
    vi.unstubAllGlobals();
  }
});

it("confirms before clearing playback positions and updates the count", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let count = 3;
  const getCount = () => count;
  const clearPositions = vi.fn(() => { const previous = count; count = 0; return previous; });
  vi.mocked(storage.usage).mockResolvedValue({ audioBytes: 0, savedAudioCount: 0, linkedAudioCount: 0, trackCount: 0 });
  const container = document.createElement("div");
  const root = createRoot(container);
  const button = (label: string) => [...container.querySelectorAll("button")].find(button => button.textContent === label)!;
  try {
    await act(async () => root.render(<AboutDialog open closeModal={() => {}} getSavedPositionCount={getCount} clearPlaybackPositions={clearPositions} />));
    expect(container.textContent).toContain("저장된 재생 위치 3개");
    await act(async () => button("재생 위치 정리").click());
    expect(clearPositions).not.toHaveBeenCalled();
    await act(async () => button("취소").click());
    expect(clearPositions).not.toHaveBeenCalled();
    await act(async () => button("재생 위치 정리").click());
    await act(async () => button("모두 지우기").click());
    expect(clearPositions).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("저장된 재생 위치 0개");
    expect(container.textContent).toContain("3개 항목의 재생 위치를 지웠어요");
    expect(button("재생 위치 정리").disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("reports a storage failure without claiming the positions were cleared", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const clearPositions = vi.fn(() => { throw new DOMException("Blocked", "SecurityError"); });
  try {
    await act(async () => root.render(<AboutDialog open closeModal={() => {}} getSavedPositionCount={() => 2} clearPlaybackPositions={clearPositions} />));
    await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "재생 위치 정리")!.click());
    await act(async () => [...container.querySelectorAll("button")].find(button => button.textContent === "모두 지우기")!.click());
    expect(container.textContent).toContain("저장된 재생 위치 2개");
    expect(container.querySelector('[role="status"]')?.textContent).toContain("SecurityError");
    expect(container.textContent).not.toContain("위치를 지웠어요");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
