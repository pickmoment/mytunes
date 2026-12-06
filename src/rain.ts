import { recentPulses } from "./groove";
import type { Groove } from "./groove";

type Impact = { x: number; y: number; time: number; strength: number };
const random = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
};
// Reconstruct drops from the audio clock so pauses and seeks preserve the water surface.
export function rainImpacts(left: Groove | undefined, right: Groove | undefined, now: number, width: number, height: number): Impact[] {
  const channels = left === right ? [{ signal: left, pan: 0 }] : [{ signal: left, pan: -1 }, { signal: right, pan: 1 }];
  const impacts: Impact[] = [];
  for (const { signal, pan } of channels) {
    for (const pulse of recentPulses(signal, now + 0.14, 2.6)) {
      if (pulse.strength < 0.08) continue;
      const count = 1 + Math.floor(pulse.strength ** 1.6 * 3);
      for (let i = 0; i < count; i++) {
        const seed = Math.round(pulse.time * 1000) + pan * 173 + i * 29.7;
        const time = pulse.time + i * 0.045;
        if (time > now + 0.14 || now - time > 2.2) continue;
        impacts.push({
          x: width * (0.1 + random(seed) * 0.8) * 0.72 + width * (0.14 + pan * 0.1),
          y: height * (0.14 + random(seed + 43) * 0.72),
          time,
          strength: pulse.strength * (i ? 0.5 + random(seed + 7) * 0.4 : 1),
        });
      }
    }
  }
  return impacts.sort((a, b) => a.time - b.time).slice(-24);
}
export function drawRain({ context, left, right, time, width, height, color, scale, light = false }: {
  context: CanvasRenderingContext2D; left?: Groove; right?: Groove; time: number;
  width: number; height: number; color: string; scale: number; light?: boolean;
}) {
  context.save();
  const surface = context.createLinearGradient(0, 0, width, height);
  surface.addColorStop(0, light ? "#d6e6e8" : "#0c2230");
  surface.addColorStop(0.5, light ? "#c1d9df" : "#102e39");
  surface.addColorStop(1, light ? "#e8efec" : "#091b26");
  context.globalAlpha = light ? 0.72 : 0.82;
  context.fillStyle = surface;
  context.fillRect(0, 0, width, height);
  if (!scale) { context.restore(); return; }
  const highlight = light ? "#285c79" : "#b5eef0";
  const shadow = light ? "#315d6e" : "#020c16";
  context.lineCap = "round";
  for (const drop of rainImpacts(left, right, time, width, height)) {
    const age = time - drop.time;
    const power = drop.strength ** 1.5 * scale;
    if (power < 0.015) continue;
    const { x, y } = drop;
    if (age < 0) {
      const approaching = Math.max(0, 1 + age / 0.14);
      context.globalAlpha = approaching * power * 0.8;
      context.strokeStyle = highlight;
      context.lineWidth = 0.7 + approaching;
      context.beginPath(); context.moveTo(x + 1.5, y - 9 * (1 - approaching)); context.lineTo(x, y); context.stroke();
      continue;
    }
    const life = 1.5 + drop.strength * 0.7;
    if (age > life) continue;
    const speed = Math.min(width, height) * (0.2 + drop.strength * 0.2);
    // Circular rings, viewed directly from above. A dark trough follows each crest.
    for (let ring = 0; ring < 3; ring++) {
      const travel = age - ring * 0.13;
      if (travel < 0) continue;
      const radius = 1.5 + speed * travel ** 0.78;
      const fade = Math.max(0, 1 - age / life) ** 1.7 * (1 - ring * 0.23) * power;
      context.globalAlpha = fade * (light ? 0.2 : 0.55);
      context.strokeStyle = shadow; context.lineWidth = 2.2;
      context.beginPath(); context.arc(x, y + 0.85, radius + 0.9, 0, Math.PI * 2); context.stroke();
      context.globalAlpha = fade * (light ? 0.7 : 0.62);
      context.strokeStyle = ring === 0 ? color : highlight; context.lineWidth = ring === 0 ? 0.95 : 0.65;
      context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.stroke();
      context.globalAlpha = fade * 0.45;
      context.strokeStyle = highlight; context.lineWidth = 1.1;
      context.beginPath(); context.arc(x, y - 0.4, radius, Math.PI * 1.06, Math.PI * 1.64); context.stroke();
    }
    // A short-lived crown and tiny droplets mark the point of impact.
    if (age < 0.28) {
      const splash = age / 0.28;
      const radius = 2 + splash * (4 + power * 6);
      context.fillStyle = highlight;
      for (let bead = 0; bead < 7; bead++) {
        const angle = bead / 7 * Math.PI * 2 + drop.time;
        context.globalAlpha = (1 - splash) ** 2 * power * 0.85;
        context.beginPath(); context.arc(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 0.6 + power * 0.6, 0, Math.PI * 2); context.fill();
      }
      context.globalAlpha = Math.exp(-age * 26) * power;
      context.beginPath(); context.arc(x, y, 1.2 + power * 1.2, 0, Math.PI * 2); context.fill();
    }
  }
  context.restore();
}
