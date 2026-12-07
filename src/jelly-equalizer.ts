import { grooveAt, type Groove } from "./groove";
import { grooveMotion, type GrooveVisualOptions } from "./groove-motion";

export function jellyExpression(time: number, index: number, level: number, mid: number, treble: number, impact: number) {
  if (level <= 0.01) return { eyes: 1, mouth: 0, look: 0, antenna: 0 };
  const phase = index * 1.73;
  const period = 2.7 + (index % 5) * 0.31;
  const cycle = ((time + phase) % period + period) % period;
  const blink = (at: number) => at >= 0 && at < 0.16 ? Math.sin(at / 0.16 * Math.PI) ** 2 : 0;
  const closing = Math.max(blink(cycle), index % 3 === 0 ? blink(cycle - 0.23) : 0);
  return {
    eyes: 1 - closing * 0.96,
    mouth: Math.min(1, Math.max(0, (mid * 0.8 + treble * 0.2) *
      (0.45 + Math.sin(time * 12 + phase) ** 2 * 0.55) + impact * 0.25)),
    look: Math.sin(time * 1.8 + phase) * 0.13 * level,
    antenna: Math.sin(time * 8 + phase) * treble * 0.18 + impact * 0.22,
  };
}

export function jellyBars(left: Groove | undefined, right: Groove | undefined, time: number, width: number, height: number, scale: number) {
  // Leave enough room for readable faces, including the narrow mobile player.
  const count = width < 160 ? 3 : 5;
  const inset = width * 0.06;
  const bankGap = width * 0.045;
  const bankWidth = Math.max(0, (width - inset * 2 - bankGap) / 2);
  const pitch = bankWidth / count;
  const floor = height * 0.82;
  const gain = Math.max(0, Math.min(1, scale));
  return [left ?? right, right ?? left].flatMap((signal, channel) => {
    const bands = grooveAt(signal, time);
    return Array.from({ length: count }, (_, i) => {
      const frequency = i / (count - 1) * 2;
      const band = Math.min(1, Math.floor(frequency));
      const mix = frequency - band;
      const level = Math.min(1, Math.sqrt(Math.max(0, bands[band] * (1 - mix) + bands[band + 1] * mix))) * gain;
      // A slight delay across the bank carries a real attack from bar to bar.
      const motion = grooveMotion(signal, signal, time - i * 0.014, gain);
      const recoil = level > 0 ? motion.spring : 0;
      const compression = level > 0 ? motion.impact : 0;
      const barWidth = Math.max(0.5, pitch * Math.min(0.88, 0.64 + compression * 0.14 - recoil * 0.08));
      const headWidth = pitch * 0.85;
      const headHeight = Math.min(headWidth * 0.86, height * 0.2);
      // Reveal a body below the head as soon as a quiet signal arrives, then
      // expand soft passages more generously without changing their opacity.
      const restHeight = height * 0.045;
      const presence = Math.min(1, level / 0.025);
      const minimumBody = Math.max(height * 0.13, headHeight * 1.05);
      const lift = height * (level ** 0.7 * 0.5 + level ** 2 * 0.12);
      const headroom = headHeight * 0.6 + 2;
      const barHeight = Math.max(2, Math.min(floor - headroom,
        restHeight + presence * (minimumBody - restHeight) + lift +
        height * (recoil * 0.1 - compression * 0.06)));
      return {
        x: inset + channel * (bankWidth + bankGap) + (i + 0.5) * pitch - barWidth / 2,
        y: floor - barHeight,
        width: barWidth, height: barHeight,
        lean: recoil * pitch * 0.16,
        level, channel,
        headWidth, headHeight,
        face: jellyExpression(time, channel * count + i, level, motion.mid, motion.treble, compression),
      };
    });
  });
}

export function drawJellyEqualizer({ context, left, right, time, width, height, color, scale, light = false }: GrooveVisualOptions) {
  if (width <= 0 || height <= 0) return;
  context.save();
  for (const bar of jellyBars(left, right, time, width, height, scale)) {
    // Reach distinct hues during ordinary movement, rather than reserving the
    // full palette for near-maximum peaks. Color most of the body with that hue.
    const rise = Math.max(0, Math.min(1, (bar.height / height - 0.1) / 0.4));
    const palette = bar.channel
      ? (light ? [[112, 73, 180], [20, 132, 185], [190, 48, 115]] : [[171, 127, 255], [81, 210, 255], [255, 105, 180]])
      : (light ? [[25, 132, 156], [111, 151, 43], [191, 119, 32]] : [[87, 216, 238], [164, 232, 100], [255, 183, 91]]);
    const segment = Math.min(1, Math.floor(rise * 2));
    const progress = rise * 2 - segment;
    const blend = progress * progress * (3 - 2 * progress);
    const tint = `rgb(${palette[segment].map((value, index) => Math.round(value + (palette[segment + 1][index] - value) * blend)).join(", ")})`;
    const fill = context.createLinearGradient(0, bar.y, 0, bar.y + bar.height);
    fill.addColorStop(0, tint);
    fill.addColorStop(0.82, tint);
    fill.addColorStop(1, color);
    context.fillStyle = fill;
    context.globalAlpha = 0.2 + bar.level * 0.7;
    context.save();
    context.translate(bar.x + bar.width / 2, bar.y + bar.height);
    context.transform(1, 0, bar.lean / bar.height, 1, 0, 0);
    context.beginPath();
    context.roundRect(-bar.width / 2, -bar.height, bar.width, bar.height, Math.min(bar.width / 2, bar.height / 2));
    context.fill();
    if (bar.level > 0.01 && bar.height > bar.headHeight * 1.1) {
      context.fillStyle = light ? "#ffffff" : "#e1fff5";
      context.globalAlpha = bar.level * (light ? 0.32 : 0.42);
      context.beginPath();
      context.roundRect(-bar.width * 0.22, -bar.height + bar.headHeight * 0.9, Math.max(0.5, bar.width * 0.16), Math.max(1, (bar.height - bar.headHeight) * 0.35), 0.5);
      context.fill();
    }
    // Little antennae and a rounded head travel with the elastic body.
    const headY = -bar.height + bar.headHeight * 0.38;
    const headTop = headY - bar.headHeight / 2;
    const opacity = bar.level > 0.01 ? 0.78 + bar.level * 0.22 : 0.35;
    context.globalAlpha = opacity;
    context.strokeStyle = tint;
    context.fillStyle = tint;
    context.lineCap = "round";
    context.lineWidth = Math.max(0.7, bar.headWidth * 0.055);
    for (const side of [-1, 1]) {
      const tipX = side * bar.headWidth * (0.36 + bar.face.antenna);
      const tipY = headTop - bar.headHeight * (0.23 + bar.face.antenna * 0.4);
      context.beginPath();
      context.moveTo(side * bar.headWidth * 0.22, headTop + 1);
      context.quadraticCurveTo(side * bar.headWidth * 0.3, tipY - 1, tipX, tipY);
      context.stroke();
      context.beginPath();
      context.arc(tipX, tipY, Math.max(0.6, bar.headWidth * 0.055), 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = fill;
    context.beginPath();
    context.ellipse(0, headY, bar.headWidth / 2, bar.headHeight / 2, 0, 0, Math.PI * 2);
    context.fill();
    const ink = "#172d32";
    const eyeY = headY - bar.headHeight * 0.1;
    for (const side of [-1, 1]) {
      const eyeX = side * bar.headWidth * 0.2;
      if (bar.face.eyes < 0.2) {
        context.strokeStyle = ink;
        context.beginPath();
        context.moveTo(eyeX - bar.headWidth * 0.1, eyeY);
        context.quadraticCurveTo(eyeX, eyeY + bar.headHeight * 0.07, eyeX + bar.headWidth * 0.1, eyeY);
        context.stroke();
      } else {
        context.fillStyle = "#fffdf0";
        context.beginPath();
        context.ellipse(eyeX, eyeY, bar.headWidth * 0.145, bar.headHeight * 0.21 * bar.face.eyes, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = ink;
        context.beginPath();
        context.ellipse(eyeX + bar.face.look * bar.headWidth * 0.3, eyeY + bar.headHeight * 0.025,
          bar.headWidth * 0.065, bar.headHeight * 0.12 * bar.face.eyes, 0, 0, Math.PI * 2);
        context.fill();
      }
    }
    const mouthY = headY + bar.headHeight * 0.23;
    context.fillStyle = ink;
    context.strokeStyle = ink;
    if (bar.face.mouth > 0.12) {
      context.beginPath();
      context.ellipse(0, mouthY, bar.headWidth * (0.065 + bar.face.mouth * 0.055),
        bar.headHeight * (0.035 + bar.face.mouth * 0.15), 0, 0, Math.PI * 2);
      context.fill();
    } else {
      context.beginPath();
      context.moveTo(-bar.headWidth * 0.1, mouthY);
      context.quadraticCurveTo(0, mouthY + bar.headHeight * 0.09, bar.headWidth * 0.1, mouthY);
      context.stroke();
    }
    context.restore();
    context.globalAlpha = bar.level * (light ? 0.06 : 0.1);
    context.fillStyle = tint;
    context.beginPath();
    context.ellipse(bar.x + bar.width / 2, height * 0.86, bar.width * 0.6, Math.max(0.5, height * 0.016), 0, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}
