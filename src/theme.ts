export const THEME_STORAGE_KEY = "mytunes-theme";

export const themes = [
  {
    id: "dark",
    name: "다크",
    english: "Original",
    description: "음악에 집중하고 싶은 순간",
    background: "#111312",
    surface: "#252e20",
    accent: "#c1ee83",
  },
  {
    id: "light",
    name: "라이트",
    english: "Daylight",
    description: "햇살처럼 가볍고 산뜻하게",
    background: "#f6f5f0",
    surface: "#ffffff",
    accent: "#426729",
  },
  {
    id: "cloud-dancer",
    name: "클라우드 댄서",
    english: "Pantone 2026",
    description: "PANTONE 11-4201 · 고요한 오프화이트",
    background: "#f0eee9",
    surface: "#fffefa",
    accent: "#6b5d4c",
  },
  {
    id: "aqua-splash",
    name: "아쿠아 스플래시",
    english: "Pantone 2027",
    description: "PANTONE 14-4812 · 맑고 청량한 블루그린",
    background: "#eef8f8",
    surface: "#85ced1",
    accent: "#206a70",
  },
] as const;
export type ThemeId = (typeof themes)[number]["id"];
export const pantoneSources: Partial<
  Record<ThemeId, { year: number; name: string; url: string }>
> = {
  "cloud-dancer": {
    year: 2026,
    name: "Cloud Dancer",
    url: "https://www.pantone.com/color-of-the-year/2026",
  },
  "aqua-splash": {
    year: 2027,
    name: "Aqua Splash",
    url: "https://www.pantone.com/color-of-the-year/2027",
  },
};

export function parseTheme(value: string | null): ThemeId {
  return themes.find((theme) => theme.id === value)?.id ?? "dark";
}
export function readTheme(): ThemeId {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "dark";
  }
}
export function isLightTheme(theme: ThemeId): boolean {
  return (
    theme === "light" || theme === "cloud-dancer" || theme === "aqua-splash"
  );
}
export function applyTheme(theme: ThemeId): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = isLightTheme(theme)
    ? "light"
    : "dark";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", themes.find((t) => t.id === theme)!.background);
}
export function storeTheme(theme: ThemeId): boolean {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    return false;
  }
}
