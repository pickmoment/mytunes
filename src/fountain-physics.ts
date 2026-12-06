import { grooveAt, recentPulses } from "./groove";
import type { Groove } from "./groove";
export const FOUNTAIN_JETS = 7;

export type WaterDrop = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  pressure: number;
  flight: number;
  birth: number;
};
const random = (seed: number) => {
  const n = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return n - Math.floor(n);
};

// A drop's launch is determined only by the audio and nozzle at its birth.
// Later beats never reshape water that is already in flight.
export function launchWaterDrop(
  signal: Groove | undefined,
  jet: number,
  birth: number,
  width: number,
  height: number,
): WaterDrop | undefined {
  if (birth < 0) return;
  const [bass, mid, high] = grooveAt(signal, birth);
  const impact = recentPulses(signal, birth, 0.55).reduce(
    (value, pulse) =>
      Math.max(value, pulse.strength * Math.exp(-(birth - pulse.time) * 8)),
    0,
  );
  const body = Math.min(1, bass * 0.85 + mid * 0.45 + high * 0.15);
  const pressure = Math.min(1, body ** 2.2 * 0.8 + impact ** 1.3 * 0.7) ** 1.8;
  const distance = Math.abs(jet - (FOUNTAIN_JETS - 1) / 2);
  const threshold =
    distance < 1 ? 0.018 : distance < 2 ? 0.09 : distance < 3 ? 0.34 : 0.7;
  if (pressure < threshold) return;
  const u = jet / (FOUNTAIN_JETS - 1);
  const seed = Math.floor(birth * 60) * 1.91 + jet * 17;
  const angle =
    (u - 0.5) * 0.32 +
    Math.sin(birth * 1.13 + jet * 0.83) * 0.4 +
    Math.sin(birth * 0.47 + jet * 2.3) * 0.2 +
    (random(seed) - 0.5) * 0.025;
  const gravity = height * 4.6;
  const peak = height * 0.78 * pressure * (0.88 + random(seed + 3) * 0.12);
  const velocity = Math.sqrt(2 * gravity * peak);
  const vy = -velocity * Math.cos(angle);
  const flight = (-2 * vy) / gravity;
  const x = width * (0.22 + u * 0.56);
  const rawVx = velocity * Math.sin(angle);
  const limit = Math.max(1, (rawVx < 0 ? x - 6 : width - 6 - x) / flight);
  const vx = Math.tanh(rawVx / limit) * limit;
  return { x, y: height - 8, vx, vy, gravity, pressure, flight, birth };
}
export function waterPosition(drop: WaterDrop, age: number) {
  return {
    x: drop.x + drop.vx * age,
    y: drop.y + drop.vy * age + (drop.gravity * age * age) / 2,
  };
}
