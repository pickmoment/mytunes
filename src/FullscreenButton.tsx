import { useSyncExternalStore } from "react";
import { Maximize, Minimize } from "lucide-react";
import { IconButton } from "./ui";

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void | Promise<void>;
};
type FullscreenRoot = HTMLElement & { webkitRequestFullscreen?: () => void | Promise<void> };

function isAppFullscreen() {
  const page: FullscreenDocument = document;
  return (page.fullscreenElement ?? page.webkitFullscreenElement) === page.documentElement;
}

function subscribe(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  document.addEventListener("webkitfullscreenchange", onChange);
  return () => {
    document.removeEventListener("fullscreenchange", onChange);
    document.removeEventListener("webkitfullscreenchange", onChange);
  };
}

export default function FullscreenButton({ onError }: { onError: (message: string) => void }) {
  const fullscreen = useSyncExternalStore(subscribe, isAppFullscreen, () => false);
  const page: FullscreenDocument = document;
  const root: FullscreenRoot = page.documentElement;
  const standard = page.fullscreenEnabled !== false && typeof root.requestFullscreen === "function" && typeof page.exitFullscreen === "function";
  const webkit = page.webkitFullscreenEnabled !== false && typeof root.webkitRequestFullscreen === "function" && typeof page.webkitExitFullscreen === "function";
  if (!standard && !webkit) return null;

  return <IconButton className="fullscreen-toggle" label={fullscreen ? "전체화면 종료" : "전체화면 보기"} onClick={async () => {
    try {
      if (standard) {
        if (isAppFullscreen()) await page.exitFullscreen();
        else await root.requestFullscreen({ navigationUI: "hide" });
      } else if (isAppFullscreen()) await page.webkitExitFullscreen?.();
      else await root.webkitRequestFullscreen?.();
    } catch {
      onError("브라우저에서 전체화면을 전환하지 못했어요.");
    }
  }}>
    {fullscreen ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
  </IconButton>;
}
