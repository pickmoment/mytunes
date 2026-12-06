import { useEffect, useRef } from "react";
import type { RefObject } from "react";

interface ShortcutActions {
  toggle: () => void;
  seek: (delta: number) => void;
  skip: (direction: number) => void;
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
      if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) keyboardActions.current.toggle();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        keyboardActions.current.seek(event.key === "ArrowLeft" ? -5 : 5);
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [searchRef]);
}
