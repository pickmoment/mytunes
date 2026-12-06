import { grooveAt, type Groove } from "./groove";

type LightColumn = { x: number; width: number; level: number; peak: number; channel: number };

function energy(signal: Groove | undefined, time: number, frequency: number) {
  const bands = grooveAt(signal, time);
  const band = frequency * 2;
  const index = Math.min(1, Math.floor(band));
  return Math.min(1, Math.sqrt(Math.max(0, bands[index] * (1 - band + index) + bands[index + 1] * (band - index))));
}

// Interpolate the three analyzed bands; this is an expressive meter, not an FFT.
// Read peak history from the audio clock so seeks and pauses stay deterministic.
export function hifiColumns(left: Groove | undefined, right: Groove | undefined, time: number, width: number, scale: number): LightColumn[] {
  const count = width < 200 ? 7 : 10;
  const inset = 12;
  const channelGap = 12;
  const bankWidth = Math.max(0, (width - inset * 2 - channelGap) / 2);
  const pitch = bankWidth / count;
  return [left, right].flatMap((signal, channel) =>
    Array.from({ length: count }, (_, i) => {
      const frequency = i / (count - 1);
      const valid = signal && time >= 0 && time < signal.duration && scale > 0;
      const level = valid ? energy(signal, time, frequency) * scale : 0;
      let peak = level;
      if (valid) {
        for (let age = 0.05; age <= 0.65; age += 0.05)
          peak = Math.max(peak, energy(signal, time - age, frequency) * scale - age * 0.75);
      }
      return {
        x: inset + channel * (bankWidth + channelGap) + i * pitch,
        width: Math.max(1, pitch - 2.5),
        level,
        peak,
        channel,
      };
    }),
  );
}

export function drawHifi({ context, left, right, time, width, height, color, scale, light = false }: {
  context: CanvasRenderingContext2D; left?: Groove; right?: Groove; time: number;
  width: number; height: number; color: string; scale: number; light?: boolean;
}) {
  context.save();
  const top = 15;
  const bottom = height - 20;
  const meterHeight = Math.max(1, bottom - top);
  const rows = Math.max(8, Math.floor(meterHeight / 4));
  const step = meterHeight / rows;
  const columns = hifiColumns(left, right, time, width, scale);
  const palette = light ? ["#237b72", color, "#a76425"] : ["#65d9c1", color, "#f3c486"];
  for (const column of columns) {
    const lit = Math.round(column.level * rows);
    for (let row = 0; row < rows; row++) {
      const y = bottom - (row + 1) * step;
      const tint = palette[row / rows > 0.8 ? 2 : row / rows > 0.45 ? 1 : 0];
      context.fillStyle = tint;
      context.globalAlpha = row < lit ? (light ? 0.8 : 0.9) : (light ? 0.06 : 0.07);
      context.fillRect(column.x, y, column.width, Math.max(1, step - 1.5));
    }
    if (column.level > 0.01) {
      const y = bottom - column.level * meterHeight;
      const halo = context.createLinearGradient(0, y - 5, 0, bottom);
      halo.addColorStop(0, color);
      halo.addColorStop(1, "transparent");
      context.fillStyle = halo;
      context.globalAlpha = column.level * (light ? 0.08 : 0.17);
      context.fillRect(column.x - 2, y - 5, column.width + 4, bottom - y + 5);
      // A restrained reflection grounds the light on the amplifier's faceplate.
      context.globalAlpha = column.level * (light ? 0.06 : 0.12);
      context.fillRect(column.x, bottom + 3, column.width, Math.min(5, column.level * 6));
    }
    if (column.peak > 0.025) {
      context.fillStyle = column.peak > 0.8 ? palette[2] : color;
      context.globalAlpha = light ? 0.65 : 0.85;
      context.fillRect(column.x, bottom - column.peak * meterHeight - 1, column.width, 1);
    }
  }
  context.fillStyle = color;
  context.globalAlpha = light ? 0.5 : 0.45;
  context.font = '7px "DM Sans", sans-serif';
  context.textAlign = "left";
  context.fillText("L", 12, height - 6);
  context.fillText("R", width / 2 + 6, height - 6);
  context.textAlign = "right";
  context.fillText("HI-FI", width - 12, height - 6);
  context.restore();
}
