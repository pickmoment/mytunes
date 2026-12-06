import { useEffect, useState } from "react";

export const TYPOGRAPHY_STORAGE_KEY = "mytunes-typography";
export const typographyStyles = [
  {
    id: "default",
    name: "기본",
    english: "Original",
    description: "익숙하고 편안한, 처음의 균형",
    fonts: "SUIT · DM Sans",
  },
  {
    id: "modern",
    name: "모던",
    english: "Quiet sophistication",
    description: "군더더기 없이 정돈된 선과 섬세한 간격",
    fonts: "SUIT · Manrope",
  },
] as const;
export type TypographyId = (typeof typographyStyles)[number]["id"];
export function parseTypography(value: string | null): TypographyId {
  return typographyStyles.find((style) => style.id === value)?.id ?? "default";
}
export function readTypography(): TypographyId {
  try {
    return parseTypography(localStorage.getItem(TYPOGRAPHY_STORAGE_KEY));
  } catch {
    return "default";
  }
}
export function applyTypography(style: TypographyId) {
  document.documentElement.dataset.typography = style;
}
export function useTypography() {
  const [typography, setTypography] = useState(readTypography);
  useEffect(() => {
    applyTypography(typography);
  }, [typography]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === TYPOGRAPHY_STORAGE_KEY || event.key === null)
        setTypography(
          parseTypography(event.key === null ? null : event.newValue),
        );
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function selectTypography(next: TypographyId): boolean {
    applyTypography(next);
    setTypography(next);
    try {
      localStorage.setItem(TYPOGRAPHY_STORAGE_KEY, next);
      return true;
    } catch {
      return false;
    }
  }
  return { typography, selectTypography };
}
