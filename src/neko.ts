import { grooveAt, recentPulses, type Groove } from "./groove";
import { nekoBounce } from "./neko-bounce";

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t ** 3 * (t * (t * 6 - 15) + 10);
}

export function nekoPose(left: Groove | undefined, right: Groove | undefined, time: number, scale: number) {
  const l = grooveAt(left, time), r = grooveAt(right, time);
  const gain = Math.max(0, Math.min(1, scale));
  const energy = Math.min(1, Math.sqrt(Math.max(0, (l[0] + r[0]) * 0.3 + (l[1] + r[1]) * 0.15 + (l[2] + r[2]) * 0.05)) * gain);
  if (!energy) time = 0;
  const pulses = [...recentPulses(left, time, 0.8), ...(left === right ? [] : recentPulses(right, time, 0.8))];
  const beat = pulses.reduce((latest, pulse) => pulse.strength >= 0.35 && pulse.time > (latest?.time ?? -1) ? pulse : latest, undefined as Groove["pulses"][number] | undefined);
  const age = beat ? time - beat.time : 1;
  const impact = (beat?.strength ?? 0) * Math.exp(-age * 5) * energy;
  const lift = age >= 0.12 && age < 0.67 ? Math.sin((age - 0.12) / 0.55 * Math.PI) * (beat?.strength ?? 0) * energy * 9 : 0;
  const paw = (bands: number[], side: number) => Math.min(1, Math.sqrt(Math.max(0, bands[1] * 0.7 + bands[2] * 0.3)) * gain) * (0.5 + Math.sin(time * 5.4 + side) * 0.5) * 12 + impact * 5;
  const balance = (r[0] + r[1] - l[0] - l[1]) / Math.max(0.2, l[0] + l[1] + r[0] + r[1]);
  // Alternate occasional accents with in-place dancing. A strong attack starts
  // one complete gesture; nearby attacks cannot restart its footwork or turn.
  const phrase = Math.floor(time / 2.8);
  const phraseStart = phrase * 2.8;
  const accentBeat = [...recentPulses(left, time, time - phraseStart), ...(left === right ? [] : recentPulses(right, time, time - phraseStart))]
    .filter(pulse => pulse.strength >= 0.65 && pulse.time - phraseStart <= 1.35)
    .sort((a, b) => a.time - b.time)[0];
  const turnBeat = phrase % 4 === 0 ? accentBeat : undefined;
  const turnAge = turnBeat ? time - turnBeat.time : 2;
  const progress = Math.max(0, Math.min(1, turnAge / 0.92));
  const eased = ease(progress);
  const turn = turnAge < 0.92 ? Math.sin(progress * Math.PI) * energy : 0;
  const cuddle = turnAge >= 0.92 && turnAge < 1.25 ? Math.sin((turnAge - 0.92) / 0.33 * Math.PI) * energy : 0;
  const reach = (bands: number[], offset: number) => Math.min(1, (Math.max(0, Math.sin(time * 3.1 + offset)) ** 3 * Math.sqrt(Math.max(0, bands[1] * 0.7 + bands[2] * 0.3)) * gain + impact * 0.65)) * (1 - cuddle);
  const stepAge = phrase % 4 === 2 && accentBeat ? time - accentBeat.time : 2;
  const stepLeft = grooveAt(left, accentBeat?.time ?? 0), stepRight = grooveAt(right, accentBeat?.time ?? 0);
  const stepBalance = stepRight[0] + stepRight[1] - stepLeft[0] - stepLeft[1];
  const stepEnergy = Math.min(1, Math.sqrt(Math.max(0, (stepLeft[0] + stepRight[0]) * 0.3 + (stepLeft[1] + stepRight[1]) * 0.15 + (stepLeft[2] + stepRight[2]) * 0.05)) * gain);
  const stepBass = Math.min(1, (stepLeft[0] + stepRight[0]) / 2);
  const direction = Math.abs(stepBalance) > 0.2 ? Math.sign(stepBalance) : Math.sin((accentBeat?.time ?? 0) * 12.9898) >= 0 ? 1 : -1;
  const outward = ease((stepAge - 0.1) / 0.4);
  const returning = ease((stepAge - 0.9) / 0.4);
  const footArc = (start: number) => {
    const t = (stepAge - start) / 0.4;
    return t > 0 && t < 1 ? Math.sin(t * Math.PI) * energy * 4 : 0;
  };
  const leadFoot = footArc(0.1), trailingFoot = footArc(0.9);
  const tap = age < 0.28 ? Math.sin(age / 0.28 * Math.PI) * impact * 2 : 0;
  const tapSide = Math.floor((beat?.time ?? 0) * 10) % 2 ? -1 : 1;
  const bounce = nekoBounce(left, right, time, gain);
  const calm = 1 - bounce.activity;
  const squatAge = phrase % 4 === 3 && accentBeat ? time - accentBeat.time : 2;
  const squat = (ease(squatAge / 0.2) - ease((squatAge - 0.45) / 0.4)) * energy;
  const preparation = age < 0.12 ? Math.sin(age / 0.12 * Math.PI) * energy * 0.65 : 0;
  const landing = age >= 0.67 && age < 0.85 ? Math.sin((age - 0.67) / 0.18 * Math.PI) * energy * 0.5 : 0;
  const crouch = Math.min(1, Math.max(squat, preparation, landing) * calm + bounce.crouch);
  return {
    energy, impact, intensity: bounce.activity, crouch,
    hop: (lift * (1 - squat) * (1 - turn * 0.35) + turn * 3) * calm + bounce.hop,
    sway: direction * (5 + stepBass * 4) * (outward - returning) * stepEnergy * calm + bounce.sway,
    lean: (direction * (leadFoot - trailingFoot) * 0.009 + balance * impact * 0.012) * calm + bounce.lean,
    leftStep: ((direction < 0 ? leadFoot : trailingFoot) + (tapSide < 0 ? tap : 0)) * calm + bounce.hop * 0.2,
    rightStep: ((direction > 0 ? leadFoot : trailingFoot) + (tapSide > 0 ? tap : 0)) * calm + bounce.hop * 0.2,
    tilt: Math.sin(time * 3.2) * energy * 0.12 * (1 - bounce.activity * 0.35),
    yaw: Math.sin(time * 1.7) * energy * 0.25 + (turnAge < 0.92 ? eased * Math.PI * 2 * (Math.floor(phrase / 4) % 2 ? -1 : 1) : 0),
    turn, cuddle,
    leftPaw: paw(l, 0) + bounce.activity * 4, rightPaw: paw(r, Math.PI) + bounce.activity * 4,
    leftReach: reach(l, 0), rightReach: reach(r, Math.PI),
    tail: Math.sin(time * 4.2) * energy * 0.35,
    ear: Math.sin(time * 8) * energy * 2,
    blink: energy > 0 && Math.sin(time * 1.7) > 0.994 ? 0.15 : 1,
  };
}

export function nekoProjection(yaw: number) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  // Ellipsoid silhouettes retain their depth even in a full side view.
  return {
    cos, sin,
    headWidth: Math.hypot(23 * cos, 17 * sin),
    bodyWidth: Math.hypot(13 * cos, 10 * sin),
    project: (x: number, z: number) => ({ x: x * cos + z * sin, depth: z * cos - x * sin }),
  };
}

export function nekoLayout(width: number, height: number, sway: number) {
  const unit = Math.min(height / 124, width / 145);
  const room = Math.max(0, width / 2 - unit * 46 - 6);
  return { unit, travel: Math.max(-1, Math.min(1, sway / 13)) * room };
}

export function drawNeko({ context: ctx, left, right, time, width, height, color, scale, light = false }: {
  context: CanvasRenderingContext2D; left?: Groove; right?: Groove; time: number;
  width: number; height: number; color: string; scale: number; light?: boolean;
}) {
  const pose = nekoPose(left, right, time, scale);
  const crouch = pose.crouch;
  const shoulderY = -31 + crouch * 10;
  const headY = -57 + crouch * 14;
  const { unit, travel } = nekoLayout(width, height, pose.sway);
  const view = nekoProjection(pose.yaw);
  const { cos, sin, project } = view;
  const front = Math.max(0, Math.min(1, cos * 3));
  const fur = light ? "#eac79e" : "#f1d4ad";
  const outline = light ? "#795b48" : "#b48b69";
  const ink = "#594839";
  ctx.save();
  ctx.translate(width / 2, height * 0.93);
  ctx.scale(unit, unit);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const ellipse = (x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, stroke = false) => {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    if (stroke) { ctx.strokeStyle = outline; ctx.lineWidth = 1.2; ctx.stroke(); }
  };
  const coat = (x: number, y: number, radius: number) => {
    const gradient = ctx.createRadialGradient(x - radius * 0.4, y - radius * 0.45, 1, x + radius * 0.25, y, radius * 1.3);
    gradient.addColorStop(0, "#fff0d9");
    gradient.addColorStop(0.55, fur);
    gradient.addColorStop(1, light ? "#cba077" : "#d9ad84");
    return gradient;
  };
  ctx.globalAlpha = 0.12;
  ellipse(travel / unit, 1, 21 - pose.hop * 0.5 + crouch * 3, 3, color);
  ctx.globalAlpha = 1;
  ctx.translate(travel / unit, -pose.hop);
  ctx.rotate(pose.lean);

  // Each limb has its own depth and rounded thickness, rather than flattening
  // the entire character. Near paws pass in front of the head during a turn.
  const arms = [-1, 1].map(side => {
    const lift = side < 0 ? pose.leftPaw : pose.rightPaw;
    const reach = (side < 0 ? pose.leftReach : pose.rightReach) * (1 - crouch * 0.7);
    const shoulder = project(side * 10, 0);
    const hand = project(side * (18 + pose.turn * 4 - pose.cuddle * 11 + reach * 13), 7);
    const y = -19 - lift - pose.turn * 5 - pose.cuddle * 7 - reach * 25 + crouch * 9;
    const bent = project(side * 17, 3);
    const elbowX = bent.x * (1 - reach) + (shoulder.x + hand.x) / 2 * reach;
    const elbowY = (-30 + crouch * 10) * (1 - reach) + (shoulderY + y) / 2 * reach;
    return { side, shoulder, hand, y, elbowX, elbowY };
  }).sort((a, b) => a.hand.depth - b.hand.depth);
  const feet = [-1, 1].map(side => {
    const step = side < 0 ? pose.leftStep : pose.rightStep;
    return { ...project(side * (8 + crouch * 3 + step * 0.35), 4), y: -3 - step };
  }).sort((a, b) => a.depth - b.depth);
  const drawArm = (arm: typeof arms[number]) => {
    const size = 1 + arm.hand.depth * 0.006;
    ctx.beginPath(); ctx.moveTo(arm.shoulder.x, shoulderY); ctx.quadraticCurveTo(arm.elbowX, arm.elbowY, arm.hand.x, arm.y);
    ctx.strokeStyle = outline; ctx.lineWidth = 8.5 * size; ctx.stroke();
    ctx.strokeStyle = arm.hand.depth < 0 ? "#d9b289" : fur; ctx.lineWidth = 6 * size; ctx.stroke();
    ellipse(arm.hand.x, arm.y, 4.5 * size, 5 * size, coat(arm.hand.x, arm.y, 5), true);
    ctx.globalAlpha = front;
    ellipse(arm.hand.x, arm.y + 0.5, 1.7 * size, 2 * size, "#d99494");
    ctx.globalAlpha = 1;
  };
  const tailBase = project(10, -8);
  const drawTail = () => {
    const a = project(35, -9), b = project(39, -16), tip = project(28, -17);
    ctx.save(); ctx.translate(tailBase.x, -15 + crouch * 4); ctx.rotate(pose.tail);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(a.x - tailBase.x, 5, b.x - tailBase.x, -29, tip.x - tailBase.x, -25);
    ctx.strokeStyle = outline; ctx.lineWidth = 8; ctx.stroke();
    ctx.strokeStyle = fur; ctx.lineWidth = 5.5; ctx.stroke(); ctx.restore();
  };
  if (tailBase.depth <= 0) drawTail();
  arms.filter(arm => arm.hand.depth <= 0).forEach(drawArm);
  feet.filter(foot => foot.depth <= 0).forEach(foot => ellipse(foot.x, foot.y, 7, 4, fur, true));
  if (crouch > 0.1) {
    for (const side of [-1, 1]) ellipse(project(side * 9, 2).x, -8, 6 + crouch * 2, crouch * 6, fur, true);
  }
  ellipse(0, -22 + crouch * 5, view.bodyWidth * (1 + crouch * 0.12), 20 - crouch * 5, coat(0, -25 + crouch * 5, 21), true);
  ctx.globalAlpha = front;
  ellipse(project(0, 10).x, -20 + crouch * 5, Math.max(0.1, 8 * Math.abs(cos)), 13 - crouch * 4, "#fff0dc");
  ctx.globalAlpha = 1;
  feet.filter(foot => foot.depth > 0).forEach(foot => ellipse(foot.x, foot.y, 7, 4, coat(foot.x, foot.y, 8), true));
  if (tailBase.depth > 0) drawTail();
  ellipse(0, -37 + crouch * 11, view.bodyWidth * 0.6, 2, color);
  ctx.globalAlpha = front;
  ellipse(project(0, 11).x, -34 + crouch * 11, 2.6, 2.8, "#d6a34e");
  ctx.globalAlpha = 1;

  ctx.save(); ctx.translate(0, headY); ctx.rotate(pose.tilt);
  const ears = [-1, 1].map(side => ({ side, ...project(side * 16, 0) })).sort((a, b) => a.depth - b.depth);
  for (const ear of ears) {
    // At profile, the nearer ear covers the farther one instead of forming
    // two overlapping spikes. Rounded tips blend into the soft cheek outline.
    if (Math.abs(cos) < 0.25 && ear.depth < 0) continue;
    const size = 1 + ear.depth * 0.003;
    const x = ear.x - sin * 2;
    const tipX = x + ear.side * cos * 1.8;
    const tipY = -29 - ear.side * pose.ear * 0.5;
    ctx.beginPath(); ctx.moveTo(x - 7 * size, -12);
    ctx.quadraticCurveTo(x - 8 * size, -21, tipX - 1.5, tipY);
    ctx.quadraticCurveTo(tipX, tipY - 2.5, tipX + 1.5, tipY);
    ctx.quadraticCurveTo(x + 8 * size, -21, x + 7 * size, -12);
    ctx.closePath(); ctx.fillStyle = ear.depth < 0 ? "#e0bc96" : fur;
    ctx.fill(); ctx.strokeStyle = outline; ctx.lineWidth = 1.2; ctx.stroke();
    if (cos > -0.2) {
      ctx.globalAlpha = Math.max(0, Math.min(1, cos + 0.5));
      ctx.beginPath(); ctx.moveTo(x - 3.5, -15);
      ctx.quadraticCurveTo(x - 4, -21, tipX, tipY + 4);
      ctx.quadraticCurveTo(x + 4, -21, x + 3.5, -15); ctx.closePath();
      ctx.fillStyle = "#e5aaa6"; ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  const w = view.headWidth;
  ctx.beginPath(); ctx.moveTo(-w * 0.9, -12);
  ctx.bezierCurveTo(-w * 0.7, -27, w * 0.7, -27, w * 0.9, -12);
  ctx.bezierCurveTo(w * 1.14, -1, w * 1.02, 13, w * 0.55, 17);
  ctx.quadraticCurveTo(0, 24, -w * 0.55, 17);
  ctx.bezierCurveTo(-w * 1.02, 13, -w * 1.14, -1, -w * 0.9, -12);
  ctx.fillStyle = coat(0, -5, 26); ctx.fill();
  ctx.strokeStyle = outline; ctx.lineWidth = 1.2; ctx.stroke();
  // Features travel across the curved surface and disappear around its edge.
  for (const side of [-1, 1]) {
    const x = side * 8.5;
    const z = 15 * Math.sqrt(1 - (x / 23) ** 2);
    const normal = z / 15 * cos - x / 23 * sin;
    const visibility = Math.max(0, Math.min(1, normal * 4));
    const eye = project(x, z);
    ctx.globalAlpha = visibility;
    ellipse(eye.x, -1, 2.1 * (0.4 + 0.6 * Math.abs(normal)), 2.9 * pose.blink, ink);
    if (pose.blink === 1) ellipse(eye.x - 0.5, -2, 0.6, 0.7, "#fff9ef");
    ctx.globalAlpha = visibility * 0.4;
    ellipse(project(side * 13, 14).x, 5, 3, 2, "#de9b94");
    ctx.globalAlpha = visibility;
    const whisker = project(side * 16, 12);
    ctx.strokeStyle = outline; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(whisker.x, 2); ctx.lineTo(whisker.x + side * 8 * cos, 0);
    ctx.moveTo(whisker.x, 6); ctx.lineTo(whisker.x + side * 8 * cos, 7); ctx.stroke();
  }
  const muzzle = project(0, 15);
  ctx.globalAlpha = Math.max(0, Math.min(1, (cos + 0.18) * 4));
  ellipse(muzzle.x, 6, 2 + 3 * Math.max(0, cos), 3.8, "#fff0dc");
  ellipse(project(0, 16).x, 3.5, 1.3, 0.9, "#bd8c87");
  ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
  const mouth = project(0, 16).x;
  const smile = 0.35 + 0.65 * Math.max(0, cos);
  ctx.beginPath(); ctx.moveTo(mouth, 4.5); ctx.lineTo(mouth, 6);
  ctx.quadraticCurveTo(mouth - 2.5 * smile, 8.5, mouth - 3 * smile, 6.5);
  ctx.moveTo(mouth, 6); ctx.quadraticCurveTo(mouth + 2.5 * smile, 8.5, mouth + 3 * smile, 6.5); ctx.stroke();
  ctx.globalAlpha = 1;
  if (cos < 0) {
    ctx.globalAlpha = Math.min(1, -cos * 3);
    ctx.strokeStyle = outline; ctx.lineWidth = 2;
    for (const x of [-6, 0, 6]) {
      const stripe = project(x, -16);
      ctx.beginPath(); ctx.moveTo(stripe.x, -20); ctx.quadraticCurveTo(stripe.x + cos, -16, stripe.x, -13); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  arms.filter(arm => arm.hand.depth > 0).forEach(drawArm);
  if (pose.cuddle > 0.1) {
    ctx.globalAlpha = pose.cuddle;
    ctx.fillStyle = "#d9899a";
    ctx.beginPath(); ctx.moveTo(29, -63);
    ctx.bezierCurveTo(20, -69, 26, -74, 29, -70);
    ctx.bezierCurveTo(32, -74, 38, -69, 29, -63); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (pose.impact > 0.3) {
    ctx.globalAlpha = pose.impact * 0.65;
    ctx.strokeStyle = color; ctx.lineWidth = 1.4;
    for (const side of [-1, 1]) {
      const x = side * 33, y = -53 - pose.impact * 5;
      ctx.beginPath(); ctx.moveTo(x - 2, y); ctx.lineTo(x + 2, y); ctx.moveTo(x, y - 3); ctx.lineTo(x, y + 3); ctx.stroke();
    }
  }
  ctx.restore();
}
