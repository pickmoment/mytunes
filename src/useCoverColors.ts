import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { Track } from "./types";
import { isLightTheme } from "./theme";
import type { ThemeId } from "./theme";
type RGB = [number, number, number];
const cache = new Map<string, RGB>();
const mix = (a: RGB, b: RGB, amount: number): RGB =>
  a.map((value, index) =>
    Math.round(value * (1 - amount) + b[index] * amount),
  ) as RGB;
const hex = (color: RGB) =>
  "#" + color.map((value) => value.toString(16).padStart(2, "0")).join("");
function luminance(color: RGB) {
  const rgb = color.map((value) => {
    const n = value / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a: RGB, b: RGB) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
async function dominantColor(artwork: string): Promise<RGB> {
  const existing = cache.get(artwork);
  if (existing) return existing;
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = artwork;
  });
  const canvas = document.createElement("canvas");
  canvas.width = 24;
  canvas.height = 24;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas unavailable");
  context.drawImage(image, 0, 0, 24, 24);
  const pixels = context.getImageData(0, 0, 24, 24).data;
  const buckets = new Map<string, { sum: RGB; count: number; score: number }>();
  let fallback: RGB = [0, 0, 0],
    total = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const color: RGB = [pixels[i], pixels[i + 1], pixels[i + 2]];
    fallback = fallback.map((n, j) => n + color[j]) as RGB;
    total++;
    const light = luminance(color);
    if (light > 0.94 || light < 0.025) continue;
    const key = color.map((n) => Math.floor(n / 32)).join(",");
    const max = Math.max(...color),
      min = Math.min(...color),
      saturation = max ? (max - min) / max : 0;
    const bucket = buckets.get(key) ?? {
      sum: [0, 0, 0] as RGB,
      count: 0,
      score: 0,
    };
    bucket.sum = bucket.sum.map((n, j) => n + color[j]) as RGB;
    bucket.count++;
    bucket.score += 0.3 + saturation;
    buckets.set(key, bucket);
  }
  const winner = [...buckets.values()].sort((a, b) => b.score - a.score)[0];
  const color: RGB = winner
    ? (winner.sum.map((n) => Math.round(n / winner.count)) as RGB)
    : total
      ? (fallback.map((n) => Math.round(n / total)) as RGB)
      : [128, 128, 128];
  cache.set(artwork, color);
  if (cache.size > 12) cache.delete(cache.keys().next().value!);
  return color;
}
export function useCoverColors(track: Track | undefined, theme: ThemeId) {
  const [enabled, setEnabledState] = useState(() => {
    try {
      return localStorage.getItem("mytunes-cover-color") === "true";
    } catch {
      return false;
    }
  });
  const [color, setColor] = useState<RGB>();
  useEffect(() => {
    let active = true;
    setColor(undefined);
    if (enabled && track?.artwork)
      dominantColor(track.artwork)
        .then((value) => {
          if (active) setColor(value);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled, track?.artwork]);
  const style = useMemo<CSSProperties | undefined>(() => {
    if (!enabled || !color) return undefined;
    const light = isLightTheme(theme),
      background = mix(
        light ? [251, 250, 247] : [17, 21, 25],
        color,
        light ? 0.22 : 0.27,
      );
    let accent = color;
    for (let i = 0; i < 30 && contrast(accent, background) < 4.8; i++)
      accent = mix(accent, light ? [0, 0, 0] : [255, 255, 255], 0.12);
    const ink =
      contrast(accent, [255, 255, 255]) > contrast(accent, [16, 22, 25])
        ? "#ffffff"
        : "#101619";
    return {
      "--surface": hex(background),
      "--surface-raised": hex(
        mix(background, light ? [255, 255, 255] : [42, 48, 51], 0.25),
      ),
      "--surface-inset": hex(
        mix(background, light ? [220, 220, 220] : [0, 0, 0], 0.12),
      ),
      "--surface-hover": hex(mix(background, accent, 0.1)),
      "--border": hex(mix(background, accent, 0.2)),
      "--border-strong": hex(mix(background, accent, 0.4)),
      "--text": light ? "#1c2b30" : "#f6f7f4",
      "--text-secondary": light ? "#34454a" : "#e1e7e3",
      "--muted": light ? "#536266" : "#c2cccc",
      "--accent": hex(accent),
      "--accent-text": hex(accent),
      "--accent-ink": ink,
      "--accent-hover": hex(
        mix(accent, light ? [0, 0, 0] : [255, 255, 255], 0.1),
      ),
      "--accent-soft": `rgba(${accent.join(",")},.1)`,
      "--accent-border": `rgba(${accent.join(",")},.35)`,
    } as CSSProperties;
  }, [enabled, color, theme]);
  function setEnabled(value: boolean) {
    setEnabledState(value);
    try {
      localStorage.setItem("mytunes-cover-color", String(value));
    } catch {}
  }
  return { enabled, setEnabled, style };
}
