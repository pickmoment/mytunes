import type { Groove } from "./groove";
import {
  FOUNTAIN_JETS,
  launchWaterDrop,
  waterPosition,
} from "./fountain-physics";
const mistSprites = new Map<boolean, HTMLCanvasElement>();
function getMistSprite(light: boolean) {
  const cached = mistSprites.get(light);
  if (cached) return cached;
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 32;
  const brush = sprite.getContext("2d");
  if (!brush) return;
  const glow = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(
    0,
    light ? "rgba(40,117,149,.65)" : "rgba(166,233,239,.65)",
  );
  glow.addColorStop(
    0.4,
    light ? "rgba(48,126,158,.24)" : "rgba(112,204,220,.24)",
  );
  glow.addColorStop(1, "rgba(112,204,220,0)");
  brush.fillStyle = glow;
  brush.fillRect(0, 0, 32, 32);
  mistSprites.set(light, sprite);
  return sprite;
}

export function drawFountain({
  context,
  left,
  right,
  time,
  width,
  height,
  color,
  scale,
  light = false,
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
  const floor = height - 8;
  if (!scale) return;
  const tint = context.createLinearGradient(0, floor, 0, height * 0.12);
  tint.addColorStop(0, color);
  tint.addColorStop(0.4, light ? "#147d91" : "#8ce8ef");
  tint.addColorStop(1, light ? "#3563a2" : "#e7fcff");
  context.lineCap = "round";
  const rate = 60;
  const tick = Math.floor(time * rate);
  const mist: {
    x: number;
    y: number;
    radius: number;
    alpha: number;
    phase: number;
  }[] = [];
  // Reconstruct recent emissions rather than bending a pre-drawn arch.
  // This also makes pausing and seeking deterministic.
  for (let jet = 0; jet < FOUNTAIN_JETS; jet++) {
    const center = (FOUNTAIN_JETS - 1) / 2;
    const signal = jet < center ? left : jet > center ? right : (left ?? right);
    for (let step = 0; step < 84; step++) {
      const birth = (tick - step - jet * 0.17) / rate;
      const drop = launchWaterDrop(signal, jet, birth, width, height);
      if (!drop) continue;
      const age = time - birth;
      if (age < 0 || age > drop.flight + 0.14) continue;
      if ((tick - step + jet * 3) % 6 === 0 && age > drop.flight * 0.25) {
        const phase = birth * 17.31 + jet * 3.71;
        const drift = age - drop.flight * 0.25;
        const anchor = waterPosition(drop, Math.min(age, drop.flight * 0.55));
        const fade = Math.sin(
          Math.PI * Math.min(1, drift / (drop.flight * 0.75 + 0.14)),
        );
        mist.push({
          x:
            anchor.x +
            Math.sin(phase) * (3 + drift * 9) +
            Math.sin(time * 0.9 + phase) * 1.5,
          y: anchor.y + Math.cos(phase * 1.7) * 3 - drift * height * 0.055,
          radius: 4 + drop.pressure * 5 + drift * 5,
          alpha: fade * Math.sqrt(drop.pressure) * scale,
          phase,
        });
      }
      const head = waterPosition(drop, Math.min(age, drop.flight));
      if (age >= drop.flight) {
        const fade = 1 - (age - drop.flight) / 0.14;
        context.strokeStyle = tint;
        context.globalAlpha = fade * drop.pressure * scale * 0.14;
        context.lineWidth = 0.65;
        context.beginPath();
        context.ellipse(
          head.x,
          floor + 1,
          1 + (1 - fade) * 4,
          0.5 + (1 - fade) * 0.9,
          0,
          0,
          Math.PI * 2,
        );
        context.stroke();
        continue;
      }
      const tail = waterPosition(drop, Math.max(0, age - 0.021));
      const falling = age > drop.flight / 2;
      const alpha = (0.2 + drop.pressure * 0.7) * scale * (falling ? 0.72 : 1);
      context.strokeStyle = tint;
      context.beginPath();
      context.moveTo(tail.x, tail.y);
      context.lineTo(head.x, head.y);
      context.lineWidth = 2.4 + drop.pressure;
      context.globalAlpha = alpha * 0.12;
      context.stroke();
      context.lineWidth = falling ? 0.8 : 1 + drop.pressure * 0.45;
      context.globalAlpha = alpha;
      context.stroke();
      context.fillStyle = light
        ? falling
          ? "#278796"
          : "#205f8e"
        : falling
          ? "#b1eef2"
          : "#efffff";
      context.globalAlpha = alpha * 0.75;
      context.beginPath();
      context.arc(
        head.x,
        head.y,
        0.55 + drop.pressure * (falling ? 0.3 : 0.45),
        0,
        Math.PI * 2,
      );
      context.fill();
    }
  }
  const sprite = getMistSprite(light);
  for (const particle of mist) {
    if (sprite) {
      context.globalAlpha = particle.alpha * 0.23;
      context.drawImage(
        sprite,
        particle.x - particle.radius,
        particle.y - particle.radius,
        particle.radius * 2,
        particle.radius * 2,
      );
    }
    const twinkle =
      Math.max(
        0,
        Math.sin(
          time * (5.5 + Math.sin(particle.phase) * 1.5) + particle.phase,
        ),
      ) ** 8;
    if (twinkle < 0.12) continue;
    context.globalAlpha = particle.alpha * twinkle * 0.85;
    context.fillStyle = light ? "#28517f" : "#edffff";
    context.beginPath();
    context.arc(particle.x, particle.y, 0.45 + twinkle * 0.5, 0, Math.PI * 2);
    context.fill();
    if (twinkle > 0.8) {
      const arm = 1.2 + twinkle * 0.7;
      context.strokeStyle = light ? "#3a6c99" : "#d9ffff";
      context.lineWidth = 0.5;
      context.beginPath();
      context.moveTo(particle.x - arm, particle.y);
      context.lineTo(particle.x + arm, particle.y);
      context.moveTo(particle.x, particle.y - arm);
      context.lineTo(particle.x, particle.y + arm);
      context.stroke();
    }
  }
  context.globalAlpha = 1;
}
