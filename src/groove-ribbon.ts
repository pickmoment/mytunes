import { grooveMotion, type GrooveVisualOptions } from "./groove-motion";
import { recentPulses, type Groove } from "./groove";

type Point = { x: number; y: number; halfWidth: number };

export function ribbonPaths(left: Groove | undefined, right: Groove | undefined, time: number, width: number, height: number, scale: number) {
  const motion = grooveMotion(left, right, time, scale);
  const clock = motion.energy > 0 ? time : 0;
  const channels = left === right ? [left] : [left, right];
  const attacks = channels.map(signal => recentPulses(signal, time, 1.2));
  return Array.from({ length: 3 }, (_, layer) => {
    const phase = layer * 1.25;
    const points: Point[] = Array.from({ length: 65 }, (_, i) => {
      const u = i / 64;
      const taper = Math.sin(u * Math.PI) ** 0.65;
      let kick = 0;
      attacks.forEach((pulses, channel) => {
        for (const pulse of pulses) {
          // A real attack travels across the silk, then rebounds and settles.
          const age = time - pulse.time - (channel ? 1 - u : u) * 0.2 - layer * 0.025;
          if (age >= 0) kick += Math.sin(age * 18) * Math.exp(-age * 5.5) * pulse.strength;
        }
      });
      kick *= motion.energy / channels.length;
      const bass = Math.sin(u * Math.PI * 2 - clock * 3.3 + phase) * motion.bass * 0.85;
      const mid = Math.sin(u * Math.PI * 4 + clock * 4.1 + phase) * motion.mid * 0.3;
      const shimmer = Math.sin(u * Math.PI * 16 - clock * 13 + phase) * motion.treble * 0.07;
      const snap = kick * 1.9 + motion.spring * Math.cos(u * Math.PI * 2 + phase) * 0.55;
      const twist = 0.22 + Math.abs(Math.cos(u * Math.PI * 2 - clock * 2.4 + phase + kick)) * 0.78;
      const halfWidth = Math.min(height * 0.085, width * 0.075) *
        (0.08 + motion.energy ** 0.65 * (0.85 + motion.impact * 0.25)) *
        (0.16 + taper * 0.84) * twist;
      return {
        x: width * (0.045 + u * 0.91),
        y: height * (0.5 + (layer - 1) * 0.11) + taper * height * 0.28 *
          Math.tanh(bass + mid + shimmer + snap + motion.balance * 0.5),
        halfWidth,
      };
    });
    return { points, energy: motion.energy, impact: motion.impact, layer };
  });
}

function edge(context: CanvasRenderingContext2D, points: Point[], side: number) {
  context.beginPath();
  points.forEach((point, i) => {
    const y = point.y + point.halfWidth * side;
    if (i) context.lineTo(point.x, y);
    else context.moveTo(point.x, y);
  });
}

function surface(context: CanvasRenderingContext2D, points: Point[]) {
  context.beginPath();
  points.forEach((point, i) => {
    if (i) context.lineTo(point.x, point.y - point.halfWidth);
    else context.moveTo(point.x, point.y - point.halfWidth);
  });
  for (let i = points.length - 1; i >= 0; i--)
    context.lineTo(points[i].x, points[i].y + points[i].halfWidth);
  context.closePath();
}

export function drawGrooveRibbon({ context, left, right, time, width, height, color, scale, light = false }: GrooveVisualOptions) {
  if (width <= 0 || height <= 0) return;
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  const palette = [light ? "#197e8e" : "#6bdddf", color, light ? "#7e60a3" : "#c2a5f4"];
  const paths = ribbonPaths(left, right, time, width, height, scale);
  // Put the accent ribbon in front. A small cast shadow separates crossings.
  for (const index of [2, 0, 1]) {
    const ribbon = paths[index];
    const tint = palette[index];
    const activity = ribbon.energy;
    context.save();
    context.translate(0, 2 + activity * 2);
    surface(context, ribbon.points);
    context.fillStyle = light ? "#304449" : "#020a0b";
    context.globalAlpha = activity * (light ? 0.12 : 0.28);
    context.fill();
    context.restore();

    surface(context, ribbon.points);
    context.fillStyle = tint;
    context.globalAlpha = 0.25 + activity * 0.65;
    context.fill();
    // Shade across each short strip, following the folds rather than the canvas.
    for (let i = 1; i < ribbon.points.length; i++) {
      const a = ribbon.points[i - 1], b = ribbon.points[i];
      const centerY = (a.y + b.y) / 2;
      const thickness = Math.max(0.1, (a.halfWidth + b.halfWidth) / 2);
      const centerX = (a.x + b.x) / 2;
      const slope = (b.y - a.y) / Math.max(0.001, b.x - a.x);
      const vertical = thickness / (1 + slope * slope);
      const sheen = context.createLinearGradient(
        centerX + slope * vertical, centerY - vertical,
        centerX - slope * vertical, centerY + vertical,
      );
      sheen.addColorStop(0, tint);
      sheen.addColorStop(0.3, light ? "#e9fff9" : "#e3fff5");
      sheen.addColorStop(0.52, tint);
      sheen.addColorStop(1, light ? "#304750" : "#183a41");
      context.fillStyle = sheen;
      context.globalAlpha = activity * (0.55 + ribbon.impact * 0.2);
      context.beginPath();
      context.moveTo(a.x, a.y - a.halfWidth);
      context.lineTo(b.x, b.y - b.halfWidth);
      context.lineTo(b.x, b.y + b.halfWidth);
      context.lineTo(a.x, a.y + a.halfWidth);
      context.closePath();
      context.fill();
    }
    edge(context, ribbon.points, -0.65);
    context.strokeStyle = light ? "#f4fffa" : "#ecfff7";
    context.globalAlpha = activity * (0.3 + ribbon.impact * 0.2);
    context.lineWidth = Math.max(0.5, height * 0.006);
    context.stroke();
    edge(context, ribbon.points, 1);
    context.strokeStyle = tint;
    context.globalAlpha = 0.2 + activity * 0.4;
    context.lineWidth = 0.65;
    context.stroke();
  }
  context.restore();
}
