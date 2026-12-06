import { describe, expect, it } from "vitest";
import { nekoLayout, nekoPose, nekoProjection } from "./neko";
import type { Groove } from "./groove";
const signal = (bass: number, mid = bass, high = bass): Groove => ({
  duration: 4, bands: [new Float32Array(40).fill(bass), new Float32Array(40).fill(mid), new Float32Array(40).fill(high)], pulses: [{ time: 1, strength: 1 }],
});
describe("music-reactive neko", () => {
  it("rests during silence, unavailable audio, mute and after the track ends", () => {
    const rest = nekoPose(undefined, undefined, 0, 1);
    expect(nekoPose(undefined, undefined, 2, 1)).toEqual(rest);
    expect(nekoPose(signal(0), signal(0), 1.2, 1)).toEqual(rest);
    expect(nekoPose(signal(1), signal(1), 1.2, 0)).toEqual(rest);
    expect(nekoPose(signal(1), signal(1), 5, 1)).toEqual(rest);
  });
  it("hops on beats and moves paws independently with stereo energy", () => {
    const left = signal(1), right = signal(0);
    const pose = nekoPose(left, right, 1.2, 1);
    expect(pose.hop).toBeGreaterThan(0);
    expect(pose.leftPaw).toBeGreaterThan(pose.rightPaw);
    expect(nekoPose(left, right, 1.2, 0.25).hop).toBeLessThan(pose.hop);
    expect(nekoPose(left, right, 1.2, 0.25).energy).toBeLessThan(pose.energy);
  });
  it("dances in place between occasional attack-driven steps, without clock-driven travel", () => {
    const groove = { ...signal(1), duration: 12, pulses: [{ time: 6, strength: 1 }] };
    const silentSide = { ...groove, bands: signal(0).bands, pulses: [] };
    for (const time of [0.6, 1.8, 3.5, 5.8, 7.5, 9.5])
      expect(nekoPose(groove, groove, time, 1).sway).toBe(0);
    const right = nekoPose(silentSide, groove, 6.3, 1);
    const left = nekoPose(groove, silentSide, 6.3, 1);
    expect(right.sway).toBeGreaterThan(0);
    expect(left.sway).toBeLessThan(0);
    expect(right.rightStep).toBeGreaterThan(right.leftStep);
    expect(left.leftStep).toBeGreaterThan(left.rightStep);
    // Hold the landing before taking a separate step back.
    expect(nekoPose(groove, groove, 6.6, 1).sway).toBe(nekoPose(groove, groove, 6.8, 1).sway);
    expect(nekoPose(groove, groove, 7.4, 1).sway).toBe(0);
    const noAttacks = { ...groove, pulses: [] };
    expect(nekoPose(noAttacks, noAttacks, 6.3, 1).sway).toBe(0);
    expect(Math.abs(nekoPose(groove, groove, 6.3, 0.25).sway)).toBeLessThan(Math.abs(nekoPose(groove, groove, 6.3, 1).sway));
    const dense = { ...groove, pulses: [...groove.pulses, { time: 6.2, strength: 1 }] };
    expect(nekoPose(dense, dense, 6.3, 1).intensity).toBeGreaterThan(nekoPose(groove, groove, 6.3, 1).intensity);
  });
  it("finishes a strong-beat turn without restarting on nearby attacks, then cuddles", () => {
    const groove = signal(1);
    const withExtraBeats = { ...groove, pulses: [...groove.pulses, { time: 1.2, strength: 1 }, { time: 1.4, strength: 1 }] };
    const back = nekoPose(groove, groove, 1.46, 1);
    expect(Math.cos(back.yaw)).toBeLessThan(0);
    expect(back.turn).toBeGreaterThan(0.9);
    expect(nekoPose(withExtraBeats, withExtraBeats, 1.46, 1).yaw).toBe(back.yaw);
    const finish = nekoPose(groove, groove, 2.06, 1);
    expect(Math.cos(finish.yaw)).toBeGreaterThan(0.9);
    expect(finish.turn).toBe(0);
    expect(finish.cuddle).toBeGreaterThan(0.5);
    const soft = { ...groove, pulses: [{ time: 1, strength: 0.4 }] };
    expect(nekoPose(soft, soft, 1.46, 1).turn).toBe(0);
  });
  it("uses the available stage width while reserving space for paws and tail", () => {
    const desktop = nekoLayout(260, 96, 13), mobile = nekoLayout(152, 133, 13);
    expect(desktop.travel).toBeGreaterThan(70);
    expect(mobile.travel).toBeGreaterThan(18);
    for (const [width, height] of [[260, 96], [152, 133]]) {
      const left = nekoLayout(width, height, -16), right = nekoLayout(width, height, 16);
      expect(left.travel).toBe(-right.travel);
      expect(right.travel + right.unit * 46).toBeLessThan(width / 2);
      expect(nekoLayout(width, height, 0).travel).toBe(0);
    }
  });
  it("retains head and body volume in profile and swaps near/far limbs on a turn", () => {
    const front = nekoProjection(0), side = nekoProjection(Math.PI / 2), back = nekoProjection(Math.PI);
    expect(side.headWidth / front.headWidth).toBeGreaterThan(0.7);
    expect(side.bodyWidth / front.bodyWidth).toBeGreaterThan(0.7);
    expect(side.project(-10, 0).depth).toBeGreaterThan(side.project(10, 0).depth);
    expect(front.project(0, -8).depth).toBeLessThan(0);
    expect(back.project(0, -8).depth).toBeGreaterThan(0);
    expect(nekoProjection(Math.PI * 2).headWidth).toBeCloseTo(front.headWidth);
  });
  it("stretches alternating arms and lifts both on a strong beat", () => {
    const groove = signal(1);
    const left = nekoPose(groove, groove, 0.5, 1);
    expect(left.leftReach).toBeGreaterThan(0.95);
    expect(left.rightReach).toBe(0);
    const right = nekoPose(groove, groove, 1.5, 1);
    expect(right.rightReach).toBeGreaterThan(right.leftReach);
    const beat = nekoPose(groove, groove, 1.02, 1);
    expect(beat.leftReach).toBeGreaterThan(0.5);
    expect(beat.rightReach).toBeGreaterThan(0.5);
    expect(nekoPose(groove, groove, 0.5, 0.25).leftReach).toBeLessThan(left.leftReach);
  });
  it("crouches before takeoff and on landing, and sometimes holds a deeper squat", () => {
    const groove = { ...signal(1), duration: 12, pulses: [{ time: 3, strength: 1 }, { time: 9, strength: 1 }] };
    const preparing = nekoPose(groove, groove, 3.06, 1);
    expect(preparing.crouch).toBeGreaterThan(0.5);
    expect(preparing.hop).toBe(0);
    const flying = nekoPose(groove, groove, 3.35, 1);
    expect(flying.crouch).toBe(0);
    expect(flying.hop).toBeGreaterThan(5);
    const landing = nekoPose(groove, groove, 3.76, 1);
    expect(landing.crouch).toBeGreaterThan(0.4);
    expect(landing.hop).toBe(0);
    expect(nekoPose(groove, groove, 9.3, 1).crouch).toBeCloseTo(1);
    expect(nekoPose(groove, groove, 9.3, 1).hop).toBeCloseTo(0);
    expect(nekoPose(groove, groove, 9.65, 1).crouch).toBeLessThan(0.6);
    expect(nekoPose(groove, groove, 9.95, 1).crouch).toBe(0);
    expect(nekoPose(groove, groove, 3.06, 0.25).crouch).toBeLessThan(preparing.crouch);
  });
  it("reconstructs movement after seeking and keeps jumps inside the display", () => {
    const groove = signal(1);
    const first = nekoPose(groove, groove, 1.2, 1);
    nekoPose(groove, groove, 3, 1);
    expect(nekoPose(groove, groove, 1.2, 1)).toEqual(first);
    expect(nekoPose(groove, groove, 1.4, 1)).not.toEqual(first);
    for (let time = 0; time < 4; time += 0.02) {
      const pose = nekoPose(groove, groove, time, 1);
      expect(pose.hop).toBeLessThanOrEqual(11);
      expect(Math.abs(pose.sway)).toBeLessThanOrEqual(16);
      for (const [width, height] of [[260, 96], [152, 133]]) {
        const { unit } = nekoLayout(width, height, pose.sway);
        expect(height * 0.93 - (pose.hop + 90) * unit).toBeGreaterThan(0);
      }
    }
  });
});
