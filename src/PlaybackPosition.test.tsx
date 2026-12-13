// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import PlaybackPosition from "./PlaybackPosition";

it("seeks from the live position, accumulates rapid taps and clamps to track boundaries", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  let time = 10;
  const onSeek = vi.fn((next: number) => { time = next; });
  const click = async (label: string) => act(async () => container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click());
  try {
    await act(async () => root.render(<PlaybackPosition position={10} duration={60} disabled={false} getPosition={() => time} onSeek={onSeek} />));
    await act(async () => container.querySelector<HTMLButtonElement>(".position-trigger")!.click());
    time = 23;
    await click("1초 앞으로");
    await click("1초 앞으로");
    expect(time).toBe(25);
    await click("5초 뒤로");
    expect(time).toBe(20);
    time = 0.5;
    await click("1초 뒤로");
    expect(time).toBe(0);
    time = 59.5;
    await click("5초 앞으로");
    expect(time).toBe(60);
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals(); }
});

it("validates direct time entry, preserves edits across playback ticks, and restores focus on close", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onSeek = vi.fn();
  const render = (position: number, disabled = false, key = "song") => act(async () => root.render(<PlaybackPosition key={key} position={position} duration={180} disabled={disabled} getPosition={() => position} onSeek={onSeek} />));
  const open = () => act(async () => container.querySelector<HTMLButtonElement>(".position-trigger")!.click());
  const fill = (value: string) => act(async () => {
    const input = container.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const submit = () => act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  try {
    await render(10);
    await open();
    for (const invalid of ["", "abc", "1:60", "-1", "3:01"]) {
      await fill(invalid);
      await submit();
      expect(container.querySelector('[role="alert"]')).not.toBeNull();
      expect(onSeek).not.toHaveBeenCalled();
    }
    await fill("1:23.5");
    await render(11);
    expect(container.querySelector("input")!.value).toBe("1:23.5");
    await submit();
    expect(onSeek).toHaveBeenCalledExactlyOnceWith(83.5);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector(".position-trigger"));
    await open();
    await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await open();
    await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await open();
    await render(0, false, "next-song");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await render(0, true, "next-song");
    expect(container.querySelector<HTMLButtonElement>(".position-trigger")!.disabled).toBe(true);
  } finally { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); }
});
