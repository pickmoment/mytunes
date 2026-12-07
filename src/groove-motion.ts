import { grooveAt, recentPulses, type Groove } from "./groove";

export type GrooveVisualOptions = {
  context: CanvasRenderingContext2D;
  left?: Groove;
  right?: Groove;
  time: number;
  width: number;
  height: number;
  color: string;
  scale: number;
  light?: boolean;
};

// Everything is sampled from the audio clock: seeking and pausing never leave
// particles or springs running on a separate animation clock.
export function grooveMotion(left: Groove | undefined, right: Groove | undefined, time: number, scale: number) {
  const l = grooveAt(left ?? right, time), r = grooveAt(right ?? left, time);
  const gain = Math.max(0, Math.min(1, scale));
  const bands = l.map((level, i) => Math.min(1, Math.sqrt(Math.max(0, (level + r[i]) / 2))) * gain);
  const energy = bands[0] * 0.5 + bands[1] * 0.35 + bands[2] * 0.15;
  const source = (left?.pulses.length ?? 0) >= (right?.pulses.length ?? 0) ? left : right;
  const pulses = recentPulses(source, time, 1).filter(pulse => pulse.strength >= 0.3);
  let spring = 0, impact = 0;
  for (const pulse of pulses) {
    const age = time - pulse.time;
    spring += Math.sin(age * 19) * Math.exp(-age * 6.5) * pulse.strength;
    impact = Math.max(impact, pulse.strength * Math.exp(-age * 12));
  }
  const beat = pulses.at(-1);
  // Count elapsed attacks with binary search so alternating steps also survive seeks.
  const attacks = source?.pulses ?? [];
  let low = 0, high = attacks.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (attacks[middle].time <= (beat?.time ?? -1)) low = middle + 1;
    else high = middle;
  }
  return {
    bass: bands[0], mid: bands[1], treble: bands[2], energy,
    balance: Math.max(-1, Math.min(1, (r[0] + r[1] - l[0] - l[1]) / 2)) * gain,
    spring: Math.max(-1, Math.min(1, spring)) * energy,
    impact: impact * energy,
    beatAge: beat ? time - beat.time : Infinity,
    direction: low % 2 ? -1 : 1,
  };
}
