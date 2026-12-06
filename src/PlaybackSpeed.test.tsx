// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import PlaybackSpeed from "./PlaybackSpeed";
it("fills A–B boundaries from markers and applies the selected times", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const onLoop = vi.fn();
  try {
    await act(async () => root.render(<PlaybackSpeed rate={1} onChange={() => {}} sleepSeconds={0} sleepActive={false} onSleep={() => {}} loop={null} onLoop={onLoop} onClearLoop={() => {}} trackId="song" duration={60} getPosition={() => 0} markers={[{ id: "a", time: 5 }, { id: "b", title: "Chorus", time: 15.5 }]} />));
    await act(async () => container.querySelector<HTMLButtonElement>(".speed-trigger")!.click());
    const button = (name: string) => [...container.querySelectorAll("button")].find(button => button.textContent?.trim() === name)!;
    await act(async () => button("A–B 반복").click());
    for (const [label, value] of [["반복 시작 마커", "a"], ["반복 끝 마커", "b"]]) {
      await act(async () => {
        const select = container.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!;
        select.value = value; select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    await act(async () => button("구간 반복 켜기").click());
    expect(onLoop).toHaveBeenCalledExactlyOnceWith(5, 15.5);
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals(); }
});

it("shows compact active icons, updates detailed tooltips and removes stopped settings", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const props = { rate: 1.25, onChange: () => {}, sleepSeconds: 300, sleepActive: true, onSleep: () => {}, loop: { start: 5, end: 15 }, onLoop: () => {}, onClearLoop: () => {}, duration: 60, getPosition: () => 0 };
  const trigger = () => container.querySelector<HTMLButtonElement>(".playback-settings-trigger")!;
  try {
    await act(async () => root.render(<PlaybackSpeed {...props} />));
    expect(trigger().textContent).toBe("1.25×");
    expect(trigger().querySelectorAll(".playback-setting-status")).toHaveLength(2);
    expect(trigger().getAttribute("aria-label")).toContain("A–B 반복 0:05 ~ 0:15");
    expect(trigger().getAttribute("title")).toContain("슬립 타이머 5:00 남음");
    await act(async () => root.render(<PlaybackSpeed {...props} sleepSeconds={299} />));
    expect(trigger().textContent).toBe("1.25×");
    expect(trigger().title).toContain("4:59 남음");
    await act(async () => root.render(<PlaybackSpeed {...props} sleepActive={false} />));
    expect(trigger().textContent).toBe("1.25×");
    expect(trigger().querySelectorAll(".playback-setting-status")).toHaveLength(1);
    expect(trigger().title).toContain("슬립 타이머 꺼짐, A–B 반복 0:05 ~ 0:15");
    await act(async () => root.render(<PlaybackSpeed {...props} rate={1} sleepActive={false} loop={null} />));
    expect(trigger().textContent).toBe("1×");
    expect(trigger().querySelectorAll(".playback-setting-status")).toHaveLength(0);
    expect(trigger().classList.contains("is-adjusted")).toBe(false);
    expect(trigger().getAttribute("aria-label")).toContain("슬립 타이머 꺼짐, A–B 반복 꺼짐");
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals(); }
});
