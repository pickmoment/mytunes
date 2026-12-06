import { useState } from "react";
import { Check, ExternalLink, Headphones, Palette, Type } from "lucide-react";
import { Dialog } from "./ui";
import { pantoneSources, themes, type ThemeId } from "./theme";
import { typographyStyles, type TypographyId } from "./typography";

interface AppearanceDialogProps {
  open: boolean;
  theme: ThemeId;
  selectTheme: (theme: ThemeId) => boolean;
  typography: TypographyId;
  selectTypography: (style: TypographyId) => boolean;
  closeModal: () => void;
}

export default function AppearanceDialog({
  open,
  theme,
  selectTheme,
  typography,
  selectTypography,
  closeModal,
}: AppearanceDialogProps) {
  const [typographyStorageError, setTypographyStorageError] = useState(false);
  const [appearanceTab, setAppearanceTab] = useState<"color" | "font">("color");
  const [themeStorageError, setThemeStorageError] = useState(false);
  const currentTheme = themes.find((option) => option.id === theme)!;
  const pantoneSource = pantoneSources[theme];
  if (!open) return null;
  return (
    <Dialog
      title="오늘은 어떤 분위기인가요?"
      eyebrow="SET YOUR MOOD"
      close={closeModal}
    >
      <p className="dialog-description">
        컬러와 글꼴로, 내 취향에 가까운 공간을 만들어 보세요.
        <br />
        선택하는 순간 화면 전체에 적용됩니다.
      </p>
      <div
        className="tab-bar appearance-tabs"
        role="tablist"
        aria-label="디자인 설정 종류"
        onKeyDown={(event) => {
          if (
            !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
          )
            return;
          event.preventDefault();
          const next =
            event.key === "Home"
              ? "color"
              : event.key === "End"
                ? "font"
                : appearanceTab === "color"
                  ? "font"
                  : "color";
          setAppearanceTab(next);
          document.getElementById(`appearance-${next}-tab`)?.focus();
        }}
      >
        <button
          role="tab"
          id="appearance-color-tab"
          aria-selected={appearanceTab === "color"}
          aria-controls="appearance-color-panel"
          tabIndex={appearanceTab === "color" ? 0 : -1}
          className={appearanceTab === "color" ? "active" : ""}
          onClick={() => setAppearanceTab("color")}
        >
          <Palette size={15} />
          컬러
        </button>
        <button
          role="tab"
          id="appearance-font-tab"
          aria-selected={appearanceTab === "font"}
          aria-controls="appearance-font-panel"
          tabIndex={appearanceTab === "font" ? 0 : -1}
          className={appearanceTab === "font" ? "active" : ""}
          onClick={() => setAppearanceTab("font")}
        >
          <Type size={15} />
          글꼴
        </button>
      </div>
      <div
        role="tabpanel"
        id="appearance-color-panel"
        aria-labelledby="appearance-color-tab"
        hidden={appearanceTab !== "color"}
      >
        <fieldset className="theme-options">
          <legend className="sr-only">화면 테마 선택</legend>
          {themes.map((option) => (
            <label
              className={`theme-option ${theme === option.id ? "is-selected" : ""}`}
              key={option.id}
              style={
                {
                  "--preview-bg": option.background,
                  "--preview-surface": option.surface,
                  "--preview-accent": option.accent,
                } as React.CSSProperties
              }
            >
              <input
                type="radio"
                name="theme"
                value={option.id}
                className="sr-only"
                checked={theme === option.id}
                onChange={() =>
                  setThemeStorageError(!selectTheme(option.id))
                }
                aria-label={`${option.name} 테마`}
              />
              <div className="theme-preview" aria-hidden="true">
                <div className="preview-sidebar">
                  <i />
                  <i />
                  <i />
                </div>
                <div className="preview-main">
                  <div className="preview-top">
                    <i />
                    <i />
                  </div>
                  <div className="preview-hero">
                    <span />
                    <i />
                  </div>
                  <div className="preview-tracks">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
                <div className="preview-player">
                  <span />
                  <i />
                  <span />
                </div>
              </div>
              <div className="theme-option-heading">
                <strong>{option.name}</strong>
                <span>{option.english}</span>
                <span className="theme-check" aria-hidden="true">
                  {theme === option.id && <Check size={12} />}
                </span>
              </div>
              <span className="theme-option-description">
                {option.description}
              </span>
            </label>
          ))}
        </fieldset>
        <p className="theme-status" role="status">
          <Check size={14} />
          {currentTheme.name} 테마 적용 중
          {themeStorageError
            ? " · 현재 화면에만 적용됩니다. 설정을 저장할 수 없어요."
            : " · 다음 방문에도 기억할게요."}
        </p>
        {pantoneSource?.map((source) => (
          <a
            key={source.url}
            className="pantone-source"
            href={source.url}
            target="_blank"
            rel="noreferrer"
          >
            {source.label}
            <ExternalLink size={12} />
          </a>
        ))}
      </div>
      <div
        role="tabpanel"
        id="appearance-font-panel"
        aria-labelledby="appearance-font-tab"
        hidden={appearanceTab !== "font"}
      >
        <fieldset className="font-options">
          <legend className="sr-only">글꼴 스타일 선택</legend>
          {typographyStyles.map((option) => (
            <label
              className={`font-option ${typography === option.id ? "is-selected" : ""}`}
              key={option.id}
            >
              <input
                className="sr-only"
                type="radio"
                name="typography"
                value={option.id}
                checked={typography === option.id}
                onChange={() =>
                  setTypographyStorageError(!selectTypography(option.id))
                }
                aria-label={`${option.name} 글꼴`}
              />
              <div className="font-option-heading">
                <strong>{option.name}</strong>
                <span>{option.english}</span>
                <span className="theme-check" aria-hidden="true">
                  {typography === option.id && <Check size={12} />}
                </span>
              </div>
              <div
                className={`font-preview font-preview-${option.id}`}
                aria-hidden="true"
              >
                <span>음악이 머무는 자리</span>
                <span>Find your rhythm.</span>
              </div>
              <p>{option.description}</p>
              <small>{option.fonts}</small>
            </label>
          ))}
        </fieldset>
        <p className="theme-status" role="status">
          <Check size={14} />
          {
            typographyStyles.find((style) => style.id === typography)!.name
          }{" "}
          글꼴 적용 중
          {typographyStorageError
            ? " · 현재 화면에만 적용됩니다. 설정을 저장할 수 없어요."
            : " · 테마와 별도로 기억할게요."}
        </p>
        <p className="font-readability-note">
          곡명과 제목은 분위기 있게, BPM과 재생 시간은 또렷하게.
        </p>
      </div>
      <button className="primary full-width" onClick={closeModal}>
        이 분위기로 듣기
        <Headphones size={16} />
      </button>
    </Dialog>
  );
}
