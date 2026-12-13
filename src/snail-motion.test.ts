import { describe, expect, it } from "vitest";
import { analyzeGroove, type Groove } from "./groove";
import { snailPose } from "./snail-motion";

const signal = (level: number): Groove => ({
  duration: 5,
  bands: [level, level * 0.6, level * 0.4].map(value => new Float32Array(100).fill(value)) as Groove["bands"],
  pulses: [{ time: 1, strength: 0.9 }, { time: 2, strength: 0.8 }],
});

describe("music-reactive snail", () => {
  it("rests completely in silence, after the track, and when muted", () => {
    const rest = snailPose(undefined, undefined, 0, 1);
    expect(snailPose(undefined, undefined, 4, 1)).toEqual(rest);
    expect(snailPose(signal(0), signal(0), 1.15, 1)).toEqual(rest);
    expect(snailPose(signal(1), signal(1), 1.15, 0)).toEqual(rest);
    expect(snailPose(signal(1), signal(1), 6, 1)).toEqual(rest);
  });

  it("reacts to audio attacks and scales motion with volume", () => {
    const groove = signal(1);
    const beat = snailPose(groove, groove, 1.08, 1);
    const soft = snailPose(groove, groove, 1.08, 0.25);
    expect(beat.lift).toBeGreaterThan(0);
    expect(soft.lift).toBeLessThan(beat.lift);
    expect(soft.energy).toBeLessThan(beat.energy);
    expect(snailPose(groove, groove, 1.6, 1)).not.toEqual(beat);
  });

  it("follows stereo balance and reconstructs the same pose after seeking", () => {
    const loud = signal(1), quiet = signal(0);
    const first = snailPose(loud, quiet, 1.12, 1);
    expect(first.look).toBeLessThan(snailPose(quiet, loud, 1.12, 1).look);
    snailPose(loud, quiet, 3, 1);
    expect(snailPose(loud, quiet, 1.12, 1)).toEqual(first);
  });

  it("pops on bass-only attacks and recoils instead of waving on an unrelated clock", () => {
    const bass = signal(1);
    bass.bands[1].fill(0);
    bass.bands[2].fill(0);
    const before = snailPose(bass, bass, 0.99, 1).leftFeeler;
    const attack = snailPose(bass, bass, 1.045, 1).leftFeeler;
    const recoil = snailPose(bass, bass, 1.16, 1).leftFeeler;
    const settled = snailPose(bass, bass, 1.8, 1).leftFeeler;
    expect(before.length).toBeGreaterThan(16);
    expect(attack.length).toBeGreaterThan(before.length + 10);
    expect(attack.flash).toBeGreaterThan(0);
    expect(recoil.bend).toBeGreaterThan(0);
    expect(recoil.length).toBeLessThan(attack.length);
    expect(settled.length).toBe(before.length);
    const noBeats = { ...bass, pulses: [] };
    expect(snailPose(noBeats, noBeats, 1.045, 1).leftFeeler.length).toBe(before.length);
  });

  it("gives each stalk its own channel's beats and scales their pop with volume", () => {
    const loud = signal(1), noAttacks = { ...signal(1), pulses: [] };
    const pose = snailPose(loud, noAttacks, 1.045, 1);
    expect(pose.leftFeeler.length).toBeGreaterThan(Math.hypot(5, 23) + 12);
    expect(pose.rightFeeler.length).toBe(Math.hypot(5, 27));
    expect(snailPose(noAttacks, loud, 1.045, 1).rightFeeler.eyePop).toBe(pose.leftFeeler.eyePop);
    expect(snailPose(loud, noAttacks, 1.045, 0.25).leftFeeler.length).toBeLessThan(pose.leftFeeler.length);
    expect(snailPose(loud, undefined, 1.045, 1).rightFeeler.eyePop).toBe(pose.leftFeeler.eyePop);
  });

  it("keeps dense drum rolls within the antenna's available headroom", () => {
    const dense = { ...signal(1), pulses: Array.from({ length: 40 }, (_, i) => ({ time: 1 + i * 0.015, strength: 1 })) };
    for (let time = 1; time < 1.9; time += 0.01) {
      const pose = snailPose(dense, dense, time, 1);
      for (const [i, feeler] of [pose.leftFeeler, pose.rightFeeler].entries()) {
        expect(feeler.length).toBeGreaterThanOrEqual(14);
        expect(feeler.length).toBeLessThanOrEqual(72);
        const tipY = pose.headBob - 34 + Math.sin(pose.headTilt) * (36 + i * 20 + feeler.tipX - 27) +
          Math.cos(pose.headTilt) * (-12 + feeler.tipY);
        expect(tipY).toBeGreaterThanOrEqual(-94.00001);
      }
    }
  });

  it("sends an elastic contraction from the neck through the belly to the tail", () => {
    const groove = signal(1);
    const headFirst = snailPose(groove, groove, 1.12, 1);
    const tailLater = snailPose(groove, groove, 1.32, 1);
    expect(headFirst.headReach).toBeGreaterThan(14);
    expect(headFirst.tailReach).toBe(0);
    expect(tailLater.tailReach).toBeGreaterThan(10);
    expect(tailLater.headReach).toBeLessThan(headFirst.headReach);
    expect(snailPose(groove, groove, 1.45, 1).headReach).toBeLessThan(0);
    expect(snailPose(groove, groove, 1.12, 0.25).headReach).toBeLessThan(headFirst.headReach);
    snailPose(groove, groove, 3, 1);
    expect(snailPose(groove, groove, 1.12, 1)).toEqual(headFirst);
  });

  it("pumps the shell like a woofer on bass attacks and springs back with volume", () => {
    const groove = signal(1);
    const before = snailPose(groove, groove, 0.99, 1);
    const thump = snailPose(groove, groove, 1.05, 1);
    const rebound = snailPose(groove, groove, 1.35, 1);
    expect(before.shellWidth).toBe(1);
    expect(before.shellHeight).toBe(1);
    expect(thump.shellThump).toBeGreaterThan(0.8);
    expect(thump.shellWidth).toBeGreaterThan(1.2);
    expect(thump.shellHeight).toBeGreaterThan(1.15);
    expect(rebound.shellThump).toBeLessThan(thump.shellThump / 5);
    expect(rebound.shellWidth).toBeLessThan(thump.shellWidth);
    expect(Math.abs(snailPose(groove, groove, 1.05, 0.25).shellWidth - 1)).toBeLessThan(thump.shellWidth - 1);
    const noBass = signal(1);
    noBass.bands[0].fill(0);
    expect(snailPose(noBass, noBass, 1.075, 1).shellWidth).toBe(1);
    expect(snailPose(groove, groove, 1.075, 0).shellWidth).toBe(1);
  });

  it("vibrates the shell rapidly on bass attacks, then lets the vibration decay", () => {
    const groove = signal(1);
    const first = snailPose(groove, groove, 1.015, 1);
    const reverse = snailPose(groove, groove, 1.05, 1);
    expect(first.shellShakeX).toBeGreaterThan(1.5);
    expect(reverse.shellShakeX).toBeLessThan(-1);
    expect(Math.abs(snailPose(groove, groove, 1.25, 1).shellShakeX)).toBeLessThan(0.3);
    expect(snailPose(groove, groove, 1.5, 1).shellShakeX).toBe(0);
    expect(Math.abs(snailPose(groove, groove, 1.015, 0.25).shellShakeX)).toBeLessThan(first.shellShakeX);
    const noBass = signal(1);
    noBass.bands[0].fill(0);
    expect(snailPose(noBass, noBass, 1.015, 1).shellShakeX).toBe(0);
    snailPose(groove, groove, 3, 1);
    expect(snailPose(groove, groove, 1.015, 1)).toEqual(first);
  });

  it("sings with the midrange, varies its vowel shape, and closes its mouth in silence", () => {
    const vocal = { ...signal(1), pulses: [] };
    const bassOnly = { ...vocal, bands: [vocal.bands[0], new Float32Array(100), new Float32Array(100)] as Groove["bands"] };
    const singing = snailPose(vocal, vocal, 1.08, 1);
    expect(singing.mouthOpen).toBeGreaterThan(0.3);
    expect(snailPose(bassOnly, bassOnly, 1.08, 1).mouthOpen).toBe(0);
    expect(snailPose(vocal, vocal, 1.24, 1).mouthRound).not.toBe(singing.mouthRound);
    expect(snailPose(vocal, vocal, 1.08, 0.25).mouthOpen).toBeLessThan(singing.mouthOpen);
    expect(snailPose(vocal, vocal, 1.08, 0).mouthOpen).toBe(0);
    expect(snailPose(signal(0), signal(0), 1.08, 1).mouthOpen).toBe(0);
  });

  it("changes antenna length and alternates a wide fan with an upright reach", () => {
    const groove = signal(1);
    const fan = snailPose(groove, groove, 1.045, 1);
    const upright = snailPose(groove, groove, 2.045, 1);
    expect(Math.abs(fan.leftFeeler.angle)).toBeGreaterThan(Math.abs(upright.leftFeeler.angle) + 0.2);
    expect(fan.leftFeeler.angle).toBeLessThan(0);
    expect(fan.rightFeeler.angle).toBeGreaterThan(0);
    expect(fan.leftFeeler.length).toBeGreaterThan(snailPose(groove, groove, 1.4, 1).leftFeeler.length + 8);
    expect(fan.leftFeeler.angle).not.toBe(-fan.rightFeeler.angle);
  });

  it("tucks short antennae almost together in quiet passages and fans out on loud beats", () => {
    const quiet = signal(0.01), loud = signal(1);
    const tucked = snailPose(quiet, quiet, 1.045, 1);
    const spread = snailPose(loud, loud, 1.045, 1);
    const gap = (pose: ReturnType<typeof snailPose>) => 20 + pose.rightFeeler.tipX - pose.leftFeeler.tipX;
    expect(gap(tucked)).toBeCloseTo(15);
    expect(tucked.leftFeeler.length).toBe(16);
    expect(tucked.rightFeeler.length).toBe(17.5);
    expect(tucked.leftFeeler.angle).toBeGreaterThan(0);
    expect(tucked.rightFeeler.angle).toBeLessThan(0);
    expect(tucked.leftFeeler.flash).toBe(0);
    expect(gap(spread)).toBeGreaterThan(gap(tucked) + 25);
    expect(spread.leftFeeler.length).toBeGreaterThan(tucked.leftFeeler.length + 15);
    expect(gap(snailPose(loud, loud, 1.045, 0))).toBeCloseTo(15);
  });

  it("opens progressively between quiet and loud passages without a threshold jump", () => {
    const poses = [0.01, 0.08, 0.16, 0.35, 1].map(level => {
      const groove = signal(level);
      return snailPose(groove, groove, 1.045, 1);
    });
    for (let i = 1; i < poses.length; i++) {
      expect(poses[i].leftFeeler.length).toBeGreaterThan(poses[i - 1].leftFeeler.length);
      expect(poses[i].rightFeeler.tipX - poses[i].leftFeeler.tipX)
        .toBeGreaterThan(poses[i - 1].rightFeeler.tipX - poses[i - 1].leftFeeler.tipX);
    }
  });

  it("holds a visibly long reach at normal listening volume even with a raised head", () => {
    const groove = signal(0.2);
    const volume = Math.sqrt(0.35); // PlayerWaveform's volume-to-visual gain.
    for (const time of [1.045, 1.12, 1.2]) {
      const pose = snailPose(groove, groove, time, volume);
      expect(pose.leftFeeler.length).toBeGreaterThan(32);
      expect(pose.rightFeeler.length).toBeGreaterThan(32);
    }
    const loud = signal(1);
    const raised = snailPose(loud, loud, 1.12, 1);
    expect(raised.headTilt).toBeLessThan(-0.1);
    expect(raised.leftFeeler.length).toBeGreaterThan(60);
    expect(raised.rightFeeler.length).toBeGreaterThan(60);
    expect(Math.hypot(raised.rightFeeler.tipX, raised.rightFeeler.tipY)).toBeCloseTo(raised.rightFeeler.length);
  });

  it("keeps extensions readable with analyzed rhythmic audio at 35% player volume", () => {
    const rate = 8000;
    const samples = Float32Array.from({ length: rate * 6 }, (_, i) => {
      const time = i / rate;
      const age = time % 0.5;
      const attack = time >= 0.5 ? Math.exp(-age * 18) : 0;
      return attack * (Math.sin(time * Math.PI * 2 * 95) * 0.7 + Math.sin(time * Math.PI * 2 * 480) * 0.25) +
        Math.sin(time * Math.PI * 2 * 240) * 0.008;
    });
    const groove = analyzeGroove(samples, rate);
    let extended = 0, frames = 0;
    for (let time = 1; time < 5; time += 0.01) {
      const pose = snailPose(groove, groove, time, Math.sqrt(0.35));
      if (Math.min(pose.leftFeeler.length, pose.rightFeeler.length) > 32) extended++;
      frames++;
    }
    expect(groove.pulses.length).toBeGreaterThan(5);
    expect(extended / frames).toBeGreaterThan(0.3);
  });

  it("raises its head on an attack, nods back, and lets the tail sway behind it", () => {
    const groove = signal(1);
    const raised = snailPose(groove, groove, 1.12, 1);
    const nod = snailPose(groove, groove, 1.42, 1);
    expect(raised.headTilt).toBeLessThan(-0.1);
    expect(raised.headBob).toBeLessThan(-3);
    expect(nod.headTilt).toBeGreaterThan(0);
    expect(raised.tailWag).not.toBe(nod.tailWag);
    expect(Math.abs(raised.tailWag)).toBeGreaterThan(1);
    expect(Math.abs(snailPose(groove, groove, 1.12, 0.25).tailWag)).toBeLessThan(Math.abs(raised.tailWag));
  });

  it("opens its mouth wide on strong beats in addition to the singing motion", () => {
    const groove = signal(1), noBeats = { ...groove, pulses: [] };
    const accent = snailPose(groove, groove, 1.045, 1).mouthOpen;
    expect(accent).toBeGreaterThan(0.9);
    expect(accent).toBeGreaterThan(snailPose(noBeats, noBeats, 1.045, 1).mouthOpen + 0.15);
    expect(snailPose(groove, groove, 1.045, 0.25).mouthOpen).toBeLessThan(accent);
  });
});
