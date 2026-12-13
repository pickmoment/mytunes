import { useEffect, useRef, useState } from "react";
import type { Track } from "./types";
import { resolveAudioBlob } from "./audio";
import { analyzeGroove } from "./groove";
import type { Groove } from "./groove";
import { drawFountain } from "./fountain";
import { drawFireworks } from "./fireworks";
import { drawRain } from "./rain";
import { drawJellyEqualizer } from "./jelly-equalizer";
import { drawNeko } from "./neko";
import { drawSnail } from "./snail";
import { drawSketchSnail } from "./sketch-snail";
import { drawGrooveRibbon } from "./groove-ribbon";
import { drawRhythmDots } from "./rhythm-dots";
import { isLightTheme, parseTheme } from "./theme";

const modes = ["fireworks", "fountain", "rain", "jelly", "neko", "snail", "sketch-snail", "ribbon", "dots", "off"] as const;
type Mode = (typeof modes)[number];
const modeNames = { fireworks: "불꽃", fountain: "분수", rain: "빗방울", jelly: "젤리 이퀄라이저", neko: "네코", snail: "달팽이", "sketch-snail": "낙서 달팽이", ribbon: "그루브 리본", dots: "리듬 도트", off: "꺼짐" };
const renderers = { fireworks: drawFireworks, fountain: drawFountain, rain: drawRain, jelly: drawJellyEqualizer, neko: drawNeko, snail: drawSnail, "sketch-snail": drawSketchSnail, ribbon: drawGrooveRibbon, dots: drawRhythmDots };
const MODE_KEY = "mytunes-visualization-mode";

type Waveform = Groove & { stereo?: [Groove, Groove] };
const cache = new Map<string, Promise<Waveform>>();

async function decodeWaveform(track: Track): Promise<Waveform> {
  const blob = await resolveAudioBlob(track);
  if (!blob || blob.size > 100 * 1024 * 1024)
    throw new Error("Waveform unavailable");
  // Decode only: never reroute the player, so CORS-restricted links remain audible.
  const context = new AudioContext();
  try {
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    const count = Math.min(
      2000000,
      Math.max(1, Math.ceil(buffer.duration * 8000)),
    );
    const analyzeChannel = (index: number) => {
      const channel = buffer.getChannelData(index);
      const samples = new Float32Array(count);
      let maximum = 0;
      for (let i = 0; i < count; i++) {
        const start = Math.floor((i / count) * channel.length);
        const end = Math.max(
          start + 1,
          Math.floor(((i + 1) / count) * channel.length),
        );
        let sum = 0;
        for (let j = start; j < end; j++) sum += channel[j];
        samples[i] = sum / (end - start);
        maximum = Math.max(maximum, Math.abs(samples[i]));
      }
      if (maximum > 0) for (let i = 0; i < count; i++) samples[i] /= maximum;
      return analyzeGroove(samples, count / buffer.duration);
    };
    const left = analyzeChannel(0);
    const right = buffer.numberOfChannels > 1 ? analyzeChannel(1) : left;
    return { ...left, stereo: [left, right] };
  } finally {
    await context.close();
  }
}
export default function PlayerWaveform({
  track,
  playing,
  position,
  volume,
  muted,
  audio,
}: {
  track?: Track;
  playing: boolean;
  position: number;
  volume: number;
  muted: boolean;
  audio: () => HTMLAudioElement | null;
}) {
  const [mode, setMode] = useState<Mode>(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (saved === "laser" || saved === "hifi") return "jelly";
      if (saved === "dancer") return "neko";
      return modes.includes(saved as Mode) ? (saved as Mode) : "fireworks";
    } catch {
      return "fireworks";
    }
  });
  const disabled = mode === "off";
  const nextMode = modes[(modes.indexOf(mode) + 1) % modes.length];
  useEffect(() => {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {}
  }, [mode]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const getAudio = useRef(audio);
  getAudio.current = audio;
  const stillPosition = playing ? 0 : position;
  const [waveform, setWaveform] = useState<Waveform>();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [color, setColor] = useState("#c1ee83");
  const [light, setLight] = useState(false);
  useEffect(() => {
    let active = true;
    setWaveform(undefined);
    if (track && !disabled) {
      let request = cache.get(track.id);
      if (!request) {
        request = decodeWaveform(track);
        cache.set(track.id, request);
        if (cache.size > 3) cache.delete(cache.keys().next().value!);
      }
      request
        .then((result) => {
          if (active) setWaveform(result);
        })
        .catch(() => {
          cache.delete(track.id);
        });
    }
    return () => {
      active = false;
    };
  }, [track?.id, disabled]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const resize = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setSize({ width: rect.width, height: rect.height });
    });
    resize.observe(element);
    const updateColor = () => {
      setLight(
        isLightTheme(
          parseTheme(document.documentElement.dataset.theme ?? null),
        ),
      );
      setColor(
        getComputedStyle(element.closest(".player") ?? document.documentElement)
          .getPropertyValue("--accent")
          .trim(),
      );
    };
    updateColor();
    const theme = new MutationObserver(updateColor);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    const host = element.closest(".player");
    if (host)
      theme.observe(host, { attributes: true, attributeFilter: ["style"] });
    return () => {
      resize.disconnect();
      theme.disconnect();
    };
  }, []);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || !size.width) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    element.width = Math.round(size.width * ratio);
    element.height = Math.round(size.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (disabled) return;
    let frame = 0;
    const draw = () => {
      const { width, height } = size;
      context.clearRect(0, 0, width, height);
      const now = getAudio.current()?.currentTime ?? stillPosition;
      const scale = muted || !volume ? 0 : Math.sqrt(volume);
      const left = waveform?.stereo?.[0] ?? waveform;
      const right = waveform?.stereo?.[1] ?? waveform;
      const render = renderers[mode];
      render({ context, left, right, time: now, width, height, color, scale, light });
      if (playing) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [
    waveform,
    playing,
    stillPosition,
    volume,
    muted,
    size,
    color,
    mode,
    disabled,
    light,
  ]);
  return (
    <button
      type="button"
      className="player-design-zone"
      aria-label={`시각화 ${modeNames[mode]}, 클릭하면 ${modeNames[nextMode]}`}
      title={`${modeNames[mode]} · 클릭하여 ${modeNames[nextMode]} 전환`}
      onClick={() =>
        setMode((value) => modes[(modes.indexOf(value) + 1) % modes.length])
      }
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.stopPropagation();
          if (event.repeat) event.preventDefault();
        }
      }}
      data-visualization={mode}
      data-visual-scheme={light ? "light" : "dark"}
      data-waveform={waveform ? "ready" : "unavailable"}
    >
      <canvas ref={canvas} className="player-waveform" aria-hidden="true" />
    </button>
  );
}
