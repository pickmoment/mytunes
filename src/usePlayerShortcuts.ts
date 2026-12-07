import { useEffect, useRef } from "react";
import type { RefObject } from "react";

const markerKeyCodes: Readonly<Record<string, string>> = { m: "KeyM", z: "KeyZ", x: "KeyX" };

interface ShortcutActions {
  toggle: () => void;
  seek: (delta: number) => void;
  skip: (direction: number) => void;
  adjustVolume: (delta: number) => void;
  addMarker?: () => void;
  moveMarker?: (direction: -1 | 1) => void;
}
export function usePlayerShortcuts(
  searchRef: RefObject<HTMLInputElement | null>,
  actions: ShortcutActions,
) {
  const keyboardActions = useRef(actions);
  keyboardActions.current = actions;
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active?.isContentEditable ||
        active?.closest(
          'input,textarea,select,[contenteditable="true"],[role="textbox"],[role="dialog"],[role="listbox"],[role="menu"]',
        ) ||
        document.querySelector('[role="dialog"][aria-modal="true"]')
      )
        return;
      if (event.metaKey || event.ctrlKey) {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          if (!event.repeat)
            keyboardActions.current.skip(event.key === "ArrowLeft" ? -1 : 1);
        }
        return;
      }
      // Physical key positions keep marker shortcuts stable across input languages.
      // Editable fields and dialogs have already been excluded above.
      const markerCode = event.code || (!event.isComposing ? markerKeyCodes[event.key.toLowerCase()] : undefined);
      if (markerCode === "KeyM" && keyboardActions.current.addMarker) {
        event.preventDefault();
        if (!event.repeat) keyboardActions.current.addMarker();
      } else if ((markerCode === "KeyZ" || markerCode === "KeyX") && keyboardActions.current.moveMarker) {
        event.preventDefault();
        if (!event.repeat) keyboardActions.current.moveMarker(markerCode === "KeyZ" ? -1 : 1);
      } else if (event.isComposing) {
        return;
      } else if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) keyboardActions.current.toggle();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        keyboardActions.current.seek(event.key === "ArrowLeft" ? -5 : 5);
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        keyboardActions.current.adjustVolume(event.key === "ArrowUp" ? 0.05 : -0.05);
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [searchRef]);
}
