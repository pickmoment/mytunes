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
    await act(async () => root.render(<AboutDialog open closeModal={() => {}} />));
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
