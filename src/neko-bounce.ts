import { grooveAt, recentPulses, type Groove } from "./groove";

type Jump = { time: number; power: number; direction: number };
const jumpsByGroove = new WeakMap<Groove, Jump[]>();
function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t ** 3 * (t * (t * 6 - 15) + 10);
}
const windup = 0.07;
const duration = (jump: Jump) => 0.22 - jump.power * 0.04;
const target = (jump: Jump) => jump.direction * (6 + jump.power * 7);

function jumpsFor(groove: Groove): Jump[] {
  let jumps = jumpsByGroove.get(groove);
  if (jumps) return jumps;
  jumps = [];
  for (const pulse of groove.pulses) {
    if (pulse.strength < 0.5 || pulse.time - (jumps.at(-1)?.time ?? -1) < 0.38) continue;
    const [bass, mid, high] = grooveAt(groove, pulse.time);
    const power = Math.min(1, Math.sqrt(Math.max(0, bass * 0.7 + mid * 0.2 + high * 0.1)) * pulse.strength);
    jumps.push({ time: pulse.time, power, direction: jumps.length % 2 ? 1 : -1 });
  }
  jumpsByGroove.set(groove, jumps);
  return jumps;
}

// Audio attacks determine both takeoff and direction. Dense attacks are spaced
// so each short flight can land; the cached schedule is independent of seeks.
export function nekoBounce(left: Groove | undefined, right: Groove | undefined, time: number, gain: number) {
  const rest = { activity: 0, sway: 0, hop: 0, lean: 0, crouch: 0 };
  if (gain <= 0) return rest;
  const source = (left?.pulses.length ?? 0) >= (right?.pulses.length ?? 0) ? left : right;
  if (!source || time < 0 || time >= source.duration) return rest;
  const l = grooveAt(left, time), r = grooveAt(right, time);
  const loudness = Math.max(l[0] * 0.7 + l[1] * 0.2 + l[2] * 0.1, r[0] * 0.7 + r[1] * 0.2 + r[2] * 0.1);
  const density = recentPulses(source, time, 1.4).reduce((sum, pulse) => {
    if (pulse.strength < 0.5) return sum;
    const age = time - pulse.time;
    return sum + pulse.strength * ease(age / 0.12) * (1 - ease((age - 0.7) / 0.7));
  }, 0);
  const activity = ease((density - 1.7) / 1.1) * ease((loudness - 0.4) / 0.45) * Math.min(1, gain);
  if (!activity) return rest;
  const jumps = jumpsFor(source);
  let low = 0, high = jumps.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (jumps[middle].time <= time) low = middle + 1;
    else high = middle;
  }
  const index = low - 1, jump = jumps[index];
  if (!jump) return rest;
  const previous = jumps[index - 1];
  const from = previous ? target(previous) * (1 - ease((jump.time - previous.time - windup - duration(previous) - 0.14) / 0.4)) : 0;
  const age = time - jump.time;
  const airborneAge = age - windup;
  const flight = Math.max(0, Math.min(1, airborneAge / duration(jump)));
  const settle = Math.max(0, Math.min(1, (airborneAge - duration(jump) - 0.14) / 0.4));
  const sway = (from + (target(jump) - from) * ease(flight)) * (1 - ease(settle));
  const hop = airborneAge < 0 ? 0 : airborneAge < duration(jump)
    ? Math.sin(flight * Math.PI) * (8 + jump.power * 8)
    : Math.sin(settle * Math.PI) * jump.power * 4;
  const landingAge = airborneAge - duration(jump);
  const crouch = airborneAge < 0 ? Math.sin(age / windup * Math.PI) * 0.75
    : landingAge >= 0 && landingAge < 0.08 ? Math.sin(landingAge / 0.08 * Math.PI) * 0.85 : 0;
  return {
    activity,
    sway: sway * activity,
    hop: Math.max(0, hop) * activity,
    crouch: Math.max(0, crouch) * activity,
    lean: (target(jump) - from) * Math.sin(flight * Math.PI) * activity * 0.0015,
  };
}
