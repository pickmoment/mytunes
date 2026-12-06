import { useEffect, useRef, useState } from "react";
import type { Track } from "./types";
import { fetchAudio } from "./audio";
import { analyzeGroove, recentPulses } from "./groove";
import type { Groove } from "./groove";
import { drawFountain } from "./fountain";
import { isLightTheme, parseTheme } from "./theme";

const modes = ["fireworks", "fountain", "off"] as const;
type Mode = (typeof modes)[number];
const modeNames = { fireworks: "불꽃", fountain: "분수", off: "꺼짐" };
const MODE_KEY = "mytunes-visualization-mode";

type Waveform = Groove & { stereo?: [Groove, Groove] };
const cache = new Map<string, Promise<Waveform>>();

async function decodeWaveform(track: Track): Promise<Waveform> {
  const blob =
    track.blob ?? (track.url ? await fetchAudio(track.url) : undefined);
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
      const random = (seed: number) => {
        const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
        return value - Math.floor(value);
      };
      const left = waveform?.stereo?.[0] ?? waveform;
      const right = waveform?.stereo?.[1] ?? waveform;
      const channels =
        left === right
          ? [{ signal: left, pan: 0 }]
          : [
              { signal: left, pan: -1 },
              { signal: right, pan: 1 },
            ];
      if (mode === "fountain") {
        drawFountain({
          context,
          left,
          right,
          time: now,
          width,
          height,
          color,
          scale,
          light,
        });
        if (playing) frame = requestAnimationFrame(draw);
        return;
      }
      const bursts: { time: number; strength: number; pan: number }[] = [];
      for (const channel of channels) {
        for (const pulse of recentPulses(channel.signal, now, 1.3)) {
          const shared = bursts.find(
            (burst) => Math.abs(burst.time - pulse.time) < 0.035,
          );
          if (shared) {
            shared.strength = Math.min(
              1,
              Math.max(shared.strength, pulse.strength) * 1.08,
            );
            shared.pan = 0;
          } else bursts.push({ ...pulse, pan: channel.pan });
        }
      }
      const palette = light
        ? [color, color, "#21668d", "#7250a5", "#a24b31", "#147f82"]
        : [color, color, "#7fdde5", "#c4a7ff", "#f5bc88", "#9be4df"];
      const glintColor = light ? "#315a7c" : "#fff9e8";
      context.lineCap = "round";
      // Each detected attack launches one burst; there is no clock-driven loop.
      for (const burst of bursts.sort((a, b) => b.time - a.time).slice(0, 8)) {
        const strength = burst.strength ** 2 * scale;
        if (strength < 0.025) continue;
        const age = now - burst.time;
        const life = 0.65 + strength * 0.5;
        if (age > life) continue;
        const seed = Math.round(burst.time * 1000) + burst.pan * 173;
        const x = width * (0.5 + burst.pan * 0.2 + (random(seed) - 0.5) * 0.22);
        const y = height - 9;
        const radius =
          Math.min(height * 0.4, width * 0.23) * (0.4 + strength * 0.7);
        const progress = age / life;
        const flash = Math.exp(-age * 24) * strength;
        if (flash > 0.01) {
          const halo = context.createRadialGradient(
            x,
            y,
            0,
            x,
            y,
            radius * 0.65,
          );
          halo.addColorStop(0, color);
          halo.addColorStop(1, "transparent");
          context.fillStyle = halo;
          context.globalAlpha = flash * 0.28;
          context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        }
        // A quiet shock ring under the sparks gives strong kicks more weight.
        context.globalAlpha = Math.exp(-age * 8) * strength * 0.24;
        context.strokeStyle = color;
        context.lineWidth = 0.8;
        context.beginPath();
        context.ellipse(
          x,
          y,
          Math.max(0.2, radius * progress * 1.8),
          Math.max(0.2, radius * progress * 0.12),
          0,
          0,
          Math.PI * 2,
        );
        context.stroke();
        const particles = Math.round(6 + strength * 34);
        for (let i = 0; i < particles; i++) {
          const jitter = random(seed + i * 13.7);
          const angle =
            (i / Math.max(1, particles - 1) - 0.5) * 1.6 + (jitter - 0.5) * 0.2;
          const speed = 0.6 + random(seed + i * 8.3 + 3) * 0.4;
          const gravity = height * 5.5;
          const peak = height * (0.07 + strength * 0.75) * speed;
          const vertical =
            Math.sqrt(2 * gravity * peak) * Math.cos(angle * 0.5);
          const horizontal =
            Math.sin(angle) *
            Math.min(width * 0.65, height * 1.6) *
            (0.4 + strength * 0.6) *
            speed;
          const particleLife = Math.min(life, (vertical * 2) / gravity);
          const t = Math.min(1, age / particleLife);
          const alpha =
            (1 - t) ** 1.15 *
            Math.min(1, age / 0.018) *
            (0.25 + strength * 0.75);
          if (alpha < 0.01) continue;
          const point = (time: number) => ({
            x: x + horizontal * time,
            y: y - vertical * time + (gravity * time * time) / 2,
          });
          const head = point(age),
            tail = point(Math.max(0, age - 0.055 - jitter * 0.04));
          const tint =
            palette[
              (i + Math.floor(random(seed + 2) * palette.length)) %
                palette.length
            ];
          const twinkle =
            ((Math.sin(age * (13 + jitter * 9) + seed + i * 2.4) + 1) / 2) **
            10;
          const glint = random(seed + i * 3.1 + 19) > 0.55 ? twinkle : 0;
          context.strokeStyle = tint;
          context.lineWidth = 0.7 + strength * 0.6;
          context.globalAlpha = alpha * 0.55;
          context.beginPath();
          context.moveTo(tail.x, tail.y);
          context.lineTo(head.x, head.y);
          context.lineWidth = 3 + strength * 1.5;
          context.globalAlpha = alpha * 0.12;
          context.stroke();
          context.lineWidth = 0.7 + strength * 0.6;
          context.globalAlpha = alpha * 0.7;
          context.stroke();
          if (glint > 0.35) {
            const glowRadius = 4 + strength * 4;
            const glow = context.createRadialGradient(
              head.x,
              head.y,
              0,
              head.x,
              head.y,
              glowRadius,
            );
            glow.addColorStop(0, glintColor);
            glow.addColorStop(0.25, tint);
            glow.addColorStop(1, "transparent");
            context.globalAlpha = alpha * glint * 0.38;
            context.fillStyle = glow;
            context.fillRect(
              head.x - glowRadius,
              head.y - glowRadius,
              glowRadius * 2,
              glowRadius * 2,
            );
            const arm = 1.5 + strength * 2 + glint * 1.5;
            context.strokeStyle = glintColor;
            context.globalAlpha = alpha * glint;
            context.lineWidth = 0.65;
            context.beginPath();
            context.moveTo(head.x - arm, head.y);
            context.lineTo(head.x + arm, head.y);
            context.moveTo(head.x, head.y - arm);
            context.lineTo(head.x, head.y + arm);
            context.stroke();
          }
          context.globalAlpha = Math.min(1, alpha * (0.65 + twinkle * 0.7));
          context.fillStyle = t < 0.12 || glint > 0.55 ? glintColor : tint;
          context.beginPath();
          context.arc(
            head.x,
            head.y,
            0.55 + strength * 0.65 * (1 - t),
            0,
            Math.PI * 2,
          );
          context.fill();
        }
        context.globalAlpha = flash * 0.9;
        context.fillStyle = glintColor;
        context.beginPath();
        context.arc(x, y, 1 + strength * 1.2, 0, Math.PI * 2);
        context.fill();
      }
      if (!bursts.length || !scale) {
        context.globalAlpha = 0.18;
        context.fillStyle = color;
        for (const offset of [-1, 0, 1]) {
          context.beginPath();
          context.arc(width / 2 + offset * 8, height - 9, 0.8, 0, Math.PI * 2);
          context.fill();
        }
      }
      context.globalAlpha = 1;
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
