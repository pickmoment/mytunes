import { recentPulses } from "./groove";
import type { Groove } from "./groove";

const random = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
};

export function fireworkPoint(x: number, y: number, radius: number, angle: number, speed: number, age: number, height: number) {
  const distance = radius * 1.1 * speed * (1 - Math.exp(-age * 3.1));
  return {
    x: x + Math.cos(angle) * distance,
    y: y + Math.sin(angle) * distance + height * 0.08 * age * age,
  };
}

export function fireworkFlight(x: number, targetY: number, strength: number, elapsed: number, height: number) {
  const duration = 0.28 + strength * 0.12;
  const progress = Math.max(0, Math.min(1, elapsed / duration));
  const rise = 1 - (1 - progress) ** 2;
  return {
    x: x - height * 0.08 * (1 - progress),
    y: height - 5 + (targetY - height + 5) * rise,
    burstAge: elapsed - duration,
  };
}

export function drawFireworks({
  context, left, right, time: now, width, height, color, scale, light = false,
}: {
  context: CanvasRenderingContext2D;
  left?: Groove;
  right?: Groove;
  time: number;
  width: number;
  height: number;
  color: string;
  scale: number;
  light?: boolean;
}) {
  const channels =
    left === right
      ? [{ signal: left, pan: 0 }]
      : [
          { signal: left, pan: -1 },
          { signal: right, pan: 1 },
        ];
  const bursts: { time: number; strength: number; pan: number }[] = [];
  for (const channel of channels) {
    for (const pulse of recentPulses(channel.signal, now, 1.8)) {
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
  // Each detected attack launches a rocket, then explodes at the same endpoint.
  for (const burst of bursts.sort((a, b) => b.time - a.time).slice(0, 8)) {
    const strength = burst.strength ** 2 * scale;
    if (strength < 0.025) continue;
    const elapsed = now - burst.time;
    const life = 0.65 + strength * 0.5;
    const seed = Math.round(burst.time * 1000) + burst.pan * 173;
    const x = width * (0.5 + burst.pan * 0.2 + (random(seed) - 0.5) * 0.22);
    const y = height * (0.48 - strength * 0.16 + random(seed + 31) * 0.04);
    const flight = fireworkFlight(x, y, strength, elapsed, height);
    const age = flight.burstAge;
    if (age > life) continue;
    if (age < 0.14) {
      const tail = fireworkFlight(x, y, strength, Math.max(0, elapsed - 0.13), height);
      const trail = context.createLinearGradient(tail.x, tail.y, flight.x, flight.y);
      trail.addColorStop(0, "transparent");
      trail.addColorStop(1, color);
      context.strokeStyle = trail;
      context.beginPath();
      context.moveTo(tail.x, tail.y);
      context.lineTo(flight.x, flight.y);
      const fade = age < 0 ? 1 : Math.max(0, 1 - age / 0.14);
      context.globalAlpha = strength * fade * 0.18;
      context.lineWidth = 4;
      context.stroke();
      context.globalAlpha = strength * fade * 0.8;
      context.lineWidth = 1;
      context.stroke();
      context.fillStyle = glintColor;
      context.globalAlpha = strength * fade;
      context.beginPath();
      context.arc(flight.x, flight.y, 0.8 + strength, 0, Math.PI * 2);
      context.fill();
    }
    if (age < 0) continue;
    const radius =
      Math.min(height * 0.3, width * 0.23) * (0.4 + strength * 0.7);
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
    // A circular shock ring expands from the explosion center.
    context.globalAlpha = Math.exp(-age * 8) * strength * 0.24;
    context.strokeStyle = color;
    context.lineWidth = 0.8;
    context.beginPath();
    context.ellipse(
      x,
      y,
      Math.max(0.2, radius * (1 - Math.exp(-progress * 4))),
      Math.max(0.2, radius * (1 - Math.exp(-progress * 4))),
      0,
      0,
      Math.PI * 2,
    );
    context.stroke();
    const particles = Math.round(6 + strength * 34);
    for (let i = 0; i < particles; i++) {
      const jitter = random(seed + i * 13.7);
      const angle =
        (i / particles) * Math.PI * 2 + (jitter - 0.5) * 0.15;
      const speed = 0.6 + random(seed + i * 8.3 + 3) * 0.4;
      const particleLife = life * (0.8 + jitter * 0.2);
      const t = Math.min(1, age / particleLife);
      const alpha =
        (1 - t) ** 1.15 *
        Math.min(1, age / 0.018) *
        (0.25 + strength * 0.75);
      if (alpha < 0.01) continue;
      const point = (time: number) => fireworkPoint(x, y, radius, angle, speed, time, height);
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
      context.arc(width / 2 + offset * 8, height - 5, 0.8, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.globalAlpha = 1;
}
