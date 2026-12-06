import { useEffect, useState } from "react";
import {
  applyTheme,
  parseTheme,
  readTheme,
  storeTheme,
  THEME_STORAGE_KEY,
} from "./theme";
import type { ThemeId } from "./theme";

export function useTheme() {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        setTheme(parseTheme(event.key === null ? null : event.newValue));
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function selectTheme(next: ThemeId): boolean {
    applyTheme(next);
    setTheme(next);
    return storeTheme(next);
  }
  return { theme, selectTheme };
}
