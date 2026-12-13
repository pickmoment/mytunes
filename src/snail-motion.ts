import { grooveMotion } from "./groove-motion";
import { recentPulses, type Groove } from "./groove";

function feelerBeat(signal: Groove | undefined, time: number, scale: number, side: number) {
  const { energy, treble, direction } = grooveMotion(signal, signal, time, 1);
  const gain = Math.sqrt(Math.max(0, Math.min(1, scale)));
  let pop = 0, rebound = 0, flash = 0;
  for (const pulse of recentPulses(signal, time, 0.65)) {
    if (pulse.strength < 0.3) continue;
    const age = time - pulse.time;
    // Hold the extension long enough to read between beats. Multiplying the
    // onset by energy and player volume repeatedly made normal music barely
    // extend the stalks, despite full-volume synthetic examples looking lively.
    pop += Math.sin(Math.min(1, age / 0.045) * Math.PI / 2) *
      Math.exp(-Math.max(0, age - 0.22) * 6) *
      Math.min(1, Math.max(0, (0.65 - age) / 0.2)) * pulse.strength;
    rebound += Math.sin(age * 32) * Math.exp(-age * 8) * pulse.strength;
    flash = Math.max(flash, Math.max(0, 1 - age / 0.16) * pulse.strength);
  }
  // Quiet passages tuck the stalks inward until the eyes almost touch. Open
  // them smoothly with the audio envelope so loud attacks have real contrast.
  const presence = Math.max(0, Math.min(1, (energy - 0.14) / 0.48));
  const openness = presence * presence * (3 - 2 * presence) * gain;
  pop = Math.min(1, pop) * openness;
  rebound = Math.max(-1, Math.min(1, rebound)) * openness;
  const tuckedLength = side < 0 ? 16 : 17.5;
  const tuckedAngle = -side * Math.asin(2.5 / tuckedLength);
  const restLength = tuckedLength + (Math.hypot(5, side < 0 ? 23 : 27) - tuckedLength) * openness;
  const restAngle = tuckedAngle + (Math.atan2(side * 5, side < 0 ? 23 : 27) - tuckedAngle) * openness;
  return {
    // Alternate a wide fan with a taller, more upright reach on real attacks.
    length: Math.max(14, Math.min(72, restLength + pop * 43 + rebound * 7)),
    angle: restAngle + side * (pop * (direction < 0 ? 0.6 : -0.12) + rebound * 0.24) +
      Math.sin(energy > 0 ? time * 5.2 + side : 0) * treble * pop * 0.22,
    bend: openness > 0 ? side * rebound * 12 + Math.sin(time * 5.2) * treble * gain * 2 : 0,
    eyePop: pop,
    flash: flash * openness,
  };
}

export function snailPose(left: Groove | undefined, right: Groove | undefined, time: number, scale: number) {
  const motion = grooveMotion(left, right, time, scale);
  const { energy, bass, spring, impact, balance } = motion;
  const clock = energy > 0 ? time : 0;
  const bodyWave = (delay: number) => {
    const wave = (signal: Groove | undefined) => recentPulses(signal, time - delay, 0.9)
      .filter(pulse => pulse.strength >= 0.3)
      .reduce((sum, pulse) => {
        const age = time - delay - pulse.time;
        return sum + Math.sin(age * 12) * Math.exp(-age * 3.8) * pulse.strength;
      }, 0);
    return Math.max(-1, Math.min(1, (wave(left ?? right) + wave(right ?? left)) / 2)) * energy;
  };
  const reach = bodyWave(0), belly = bodyWave(0.1), tail = bodyWave(0.2);
  const shellBeat = grooveMotion(left, right, time - 0.075, scale);
  const shellPulse = energy > 0 ? shellBeat.impact * bass : 0;
  const shellSpring = energy > 0 ? shellBeat.spring * bass : 0;
  const woofer = (signal: Groove | undefined) => recentPulses(signal, time, 0.65)
    .filter(pulse => pulse.strength >= 0.3)
    .reduce((sum, pulse) => {
      const age = time - pulse.time;
      return sum + Math.sin(Math.min(1, age / 0.05) * Math.PI / 2) *
        Math.exp(-Math.max(0, age - 0.05) * 8) * pulse.strength;
    }, 0);
  const rawBass = grooveMotion(left, right, time, 1).bass;
  const shellThump = energy > 0 ? Math.min(1, (woofer(left ?? right) + woofer(right ?? left)) / 2) *
    rawBass * Math.sqrt(Math.max(0, Math.min(1, scale))) : 0;
  const shellRing = (frequency: number) => {
    if (!energy || !bass) return 0;
    const ring = (signal: Groove | undefined) => recentPulses(signal, time, 0.4)
      .filter(pulse => pulse.strength >= 0.3)
      .reduce((sum, pulse) => {
        const age = time - pulse.time;
        return sum + Math.sin(age * frequency) * Math.exp(-age * 11) * pulse.strength;
      }, 0);
    return Math.max(-1, Math.min(1, (ring(left ?? right) + ring(right ?? left)) / 2)) * energy * bass;
  };
  const headTilt = -reach * 0.38 + tail * 0.16;
  const headBob = -reach * 8;
  const feelers = [-1, 1].map(side => {
    const feeler = feelerBeat(side < 0 ? left ?? right : right ?? left, time, scale, side);
    const baseX = side < 0 ? 36 : 56;
    // Keep the full extension when the head rises: fan outward to make room
    // vertically instead of silently shortening the stalks at the beat peak.
    const anchorY = -34 + headBob + Math.sin(headTilt) * (baseX - 27) - Math.cos(headTilt) * 12;
    const { length } = feeler;
    const clearance = Math.max(0, anchorY + 94);
    const angle = Math.cos(headTilt + feeler.angle) * length > clearance
      ? side * Math.acos(Math.min(1, clearance / length)) - headTilt
      : feeler.angle;
    return { ...feeler, angle, tipX: Math.sin(angle) * length, tipY: -Math.cos(angle) * length };
  });
  return {
    energy,
    crawl: Math.sin(clock * 1.5) * energy,
    headReach: reach * 36 + Math.sin(clock * 2.7) * energy * 5,
    headBob,
    headTilt,
    tailReach: tail * 25,
    tailWag: Math.max(-9, Math.min(6, Math.sin(clock * 4.4) * energy * 5 + tail * 4)),
    bellyWave: belly * 7,
    shellShift: belly * 6,
    shellWidth: 1 + shellPulse * 0.18 - shellSpring * 0.05 + shellThump * 0.26,
    shellHeight: 1 - shellPulse * 0.16 + shellSpring * 0.09 + shellThump * 0.22,
    shellThump,
    shellShakeX: shellRing(95) * 3.6,
    shellShakeY: shellRing(117) * 1.8,
    shellShakeTilt: shellRing(79) * 0.045,
    lift: Math.max(0, spring) * 5,
    shellTilt: shellSpring * 0.25 + Math.sin(clock * 2.8) * bass * 0.045,
    leftFeeler: feelers[0],
    rightFeeler: feelers[1],
    look: balance * 1.5 + Math.sin(clock * 1.3) * energy * 0.7,
    blink: energy > 0 && Math.sin(clock * 1.9) > 0.992 ? 0.12 : 1,
    smile: impact,
    mouthOpen: Math.min(1, motion.mid * (0.25 + Math.sin(clock * 10.5) ** 2 * 0.8) + impact * 0.9),
    mouthRound: energy > 0 ? (0.5 + Math.sin(clock * 6.3) * 0.5) * motion.mid : 0,
    ripple: Math.sin(clock * 6) * energy,
  };
}
