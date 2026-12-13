export const THEME_STORAGE_KEY = "mytunes-theme";

// Screen approximations of the Pantone TCX references used in paired themes.
const pantoneColors = {
  sandDollar: { name: "Sand Dollar", code: "13-1106", hex: "#decdbe" },
  cloudDancer: { name: "Cloud Dancer", code: "11-4201", hex: "#f0eee9" },
  marsala: { name: "Marsala", code: "18-1438", hex: "#955251" },
  paleBanana: { name: "Pale Banana", code: "12-0824", hex: "#fae199" },
} as const;

export const themes = [
  {
    id: "dark",
    scheme: "dark",
    name: "다크",
    english: "Original",
    description: "음악에 집중하고 싶은 순간",
    background: "#111312",
    surface: "#252e20",
    accent: "#c1ee83",
  },
  {
    id: "light",
    scheme: "light",
    name: "라이트",
    english: "Daylight",
    description: "햇살처럼 가볍고 산뜻하게",
    background: "#f6f5f0",
    surface: "#ffffff",
    accent: "#426729",
  },
  {
    id: "cloud-dancer",
    scheme: "light",
    name: "클라우드 댄서",
    english: "Pantone 2026",
    description: "PANTONE 11-4201 · 고요한 오프화이트",
    background: "#f0eee9",
    surface: "#fffefa",
    accent: "#6b5d4c",
  },
  {
    id: "aqua-splash",
    scheme: "light",
    name: "아쿠아 스플래시",
    english: "Pantone 2027",
    description: "PANTONE 14-4812 · 맑고 청량한 블루그린",
    background: "#eef8f8",
    surface: "#85ced1",
    accent: "#206a70",
  },
  {
    id: "sand-dollar-cloud-dancer",
    scheme: "light",
    name: "샌드 · 클라우드",
    english: "Sand Dollar / Cloud Dancer",
    description: "따뜻한 모래빛 바탕에 부드러운 오프화이트",
    background: pantoneColors.sandDollar.hex,
    surface: "#e9ddd2",
    accent: pantoneColors.cloudDancer.hex,
  },
  {
    id: "sand-dollar-marsala",
    scheme: "light",
    name: "샌드 · 마르살라",
    english: "Sand Dollar / Marsala",
    description: "따뜻한 모래빛 바탕에 깊이 있는 와인빛",
    background: pantoneColors.sandDollar.hex,
    surface: "#e9ddd2",
    accent: pantoneColors.marsala.hex,
  },
  {
    id: "cloud-dancer-pale-banana",
    scheme: "light",
    name: "클라우드 · 바나나",
    english: "Cloud Dancer / Pale Banana",
    description: "고요한 오프화이트 바탕에 은은한 바나나빛",
    background: pantoneColors.cloudDancer.hex,
    surface: "#fffdf7",
    accent: pantoneColors.paleBanana.hex,
  },
  {
    id: "mist-blue",
    scheme: "light",
    name: "미스트 · 블루",
    english: "Mist / Blue",
    description: "맑은 미스트 바탕에 부드러운 더스티 블루",
    background: "#f7f8fa",
    surface: "#ffffff",
    accent: "#a3bdd3",
  },
  {
    id: "linen-blue",
    scheme: "light",
    name: "리넨 · 블루",
    english: "Linen / Blue",
    description: "따뜻한 리넨 바탕에 차분한 스틸 블루",
    background: "#efece6",
    surface: "#f8f6f2",
    accent: "#7ba0c0",
  },
  {
    id: "cocoa-blue",
    scheme: "dark",
    name: "코코아 · 블루",
    english: "Cocoa / Blue",
    description: "깊은 코코아 바탕에 차분한 더스티 블루",
    background: "#262422",
    surface: "#32302d",
    accent: "#9bb4c0",
  },
  {
    id: "porcelain-rose",
    scheme: "light",
    name: "포슬린 · 로즈",
    english: "Porcelain / Rose",
    description: "깨끗한 오프화이트 바탕에 은은한 로즈빛",
    background: "#f5f5f7",
    surface: "#ffffff",
    accent: "#eddfe0",
  },
  {
    id: "aqua-lemon",
    scheme: "light",
    name: "아쿠아 · 레몬",
    english: "Aqua / Lemon",
    description: "톡 터지는 시트러스 옐로와 얼음처럼 시원한 민트",
    background: "#e9f8f5",
    surface: "#f8fffc",
    accent: "#dfff00",
  },
] as const;
export type ThemeId = (typeof themes)[number]["id"];
function colorSource(
  color: (typeof pantoneColors)[keyof typeof pantoneColors],
) {
  return {
    label: `PANTONE ${color.code} TCX · ${color.name}`,
    url: `https://www.pantone.com/color-finder/${color.code}-TCX`,
  };
}
export const pantoneSources: Partial<
  Record<ThemeId, { label: string; url: string }[]>
> = {
  "cloud-dancer": [
    {
      label: "2026 팬톤 올해의 컬러 · Cloud Dancer",
      url: "https://www.pantone.com/color-of-the-year/2026",
    },
  ],
  "aqua-splash": [
    {
      label: "2027 팬톤 올해의 컬러 · Aqua Splash",
      url: "https://www.pantone.com/color-of-the-year/2027",
    },
  ],
  "sand-dollar-cloud-dancer": [
    colorSource(pantoneColors.sandDollar),
    colorSource(pantoneColors.cloudDancer),
  ],
  "sand-dollar-marsala": [
    colorSource(pantoneColors.sandDollar),
    colorSource(pantoneColors.marsala),
  ],
  "cloud-dancer-pale-banana": [
    colorSource(pantoneColors.cloudDancer),
    colorSource(pantoneColors.paleBanana),
  ],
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
  return themes.find((option) => option.id === theme)?.scheme === "light";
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
