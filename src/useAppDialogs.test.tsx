// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAppDialogs } from "./useAppDialogs";
import type { Track } from "./types";

let root: Root;
let dialogs: ReturnType<typeof useAppDialogs>;
const track = { id: "one" } as Track;
function Harness() { dialogs = useAppDialogs(); return null; }
async function hashchange(hash: string) {
  await act(async () => {
    history.replaceState(null, "", `/${hash}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  history.replaceState(null, "", "/");
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Harness />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

it("replaces the editor with the playlist composer and ignores a stale editor close", async () => {
  await act(async () => dialogs.setEditing(track));
  expect(dialogs.editing).toBe(track);
  await act(async () => dialogs.setModal("playlist"));
  expect(dialogs.editing).toBeNull();
  await act(async () => dialogs.closeEdit());
  expect(dialogs.modal).toBe("playlist");
  await act(async () => dialogs.closeModal());
  expect(dialogs.modal).toBeNull();
});

it("opens shared links exclusively and preserves unrelated hash parameters on dismissal", async () => {
  await act(async () => dialogs.setEditing(track));
  await hashchange("#share=payload&other=keep");
  expect(dialogs.editing).toBeNull();
  expect(dialogs.sharedHash).toBe("#share=payload&other=keep");
  await act(async () => dialogs.closeModal());
  expect(dialogs.sharedHash).not.toBeNull();
  await act(async () => dialogs.closeShared());
  expect(dialogs.sharedHash).toBeNull();
  expect(window.location.hash).toBe("#other=keep");
});

it("handles shared links on first mount and closes them when removed from the URL", async () => {
  await act(async () => root.unmount());
  history.replaceState(null, "", "/#share=initial");
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Harness />));
  expect(dialogs.sharedHash).toBe("#share=initial");
  await hashchange("#other=keep");
  expect(dialogs.sharedHash).toBeNull();
  await act(async () => dialogs.setModal("theme"));
  await hashchange("#other=changed");
  expect(dialogs.modal).toBe("theme");
});

it("opens channel shares exclusively and cleans up only their hash parameter", async () => {
  await act(async () => dialogs.setModal("about"));
  await hashchange("#channels=payload&other=keep");
  expect(dialogs.modal).toBeNull();
  expect(dialogs.sharedHash).toBeNull();
  expect(dialogs.sharedChannelsHash).toBe("#channels=payload&other=keep");
  await act(async () => dialogs.closeModal());
  expect(dialogs.sharedChannelsHash).not.toBeNull();
  await act(async () => dialogs.closeSharedChannels());
  expect(dialogs.sharedChannelsHash).toBeNull();
  expect(window.location.hash).toBe("#other=keep");
  await act(async () => root.unmount());
  history.replaceState(null, "", "/#channels=initial");
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Harness />));
  expect(dialogs.sharedChannelsHash).toBe("#channels=initial");
  await hashchange("#other=changed");
  expect(dialogs.sharedChannelsHash).toBeNull();
});
