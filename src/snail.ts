import { grooveMotion, type GrooveVisualOptions } from "./groove-motion";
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

export function drawSnail({ context: ctx, left, right, time, width, height, color, scale, light = false }: GrooveVisualOptions) {
  if (width <= 0 || height <= 0) return;
  const pose = snailPose(left, right, time, scale);
  const headPoint = (x: number, y: number) => ({
    x: pose.headReach + 27 + Math.cos(pose.headTilt) * (x - 27) - Math.sin(pose.headTilt) * (y + 34),
    y: pose.headBob - 34 + Math.sin(pose.headTilt) * (x - 27) + Math.cos(pose.headTilt) * (y + 34),
  });
  const tips = [pose.leftFeeler, pose.rightFeeler].map((feeler, i) => headPoint(36 + i * 20 + feeler.tipX, -46 + feeler.tipY));
  // Reserve room for the actual head angle and both splayed antennae.
  const leftExtent = Math.max(84, 69 + pose.tailReach, ...tips.map(tip => 19 - tip.x));
  const rightExtent = Math.max(76, headPoint(74, -17).x + 2, ...tips.map(tip => tip.x + 19));
  const unit = Math.min(width / Math.max(240, leftExtent + rightExtent + 16), height / 132);
  const center = width / 2 + (leftExtent - rightExtent) * unit / 2;
  const room = Math.max(0, (width - (leftExtent + rightExtent) * unit) / 2 - 4);
  const travel = pose.crawl * Math.min(room, 13 * unit);
  const ink = "#344c45";
  const outline = light ? "#548578" : "#6b9c8b";
  const ellipse = (x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  ctx.save();
  ctx.translate(center + travel, height * 0.9);
  ctx.scale(unit, unit);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // A pearly little trail sits behind the tail, catching the player's accent.
  ctx.globalAlpha = light ? 0.16 : 0.22;
  ellipse(-17, 3, 58, 3.2, color);
  for (let i = 0; i < 3; i++) {
    ellipse(-72 - i * 5, 1 + i % 2, 1.5 - i * 0.3, 0.8, color);
  }
  ctx.globalAlpha = 1;
  ctx.translate(0, -pose.lift);

  // Stretch the neck and tail separately. The shell and face retain their
  // rounded shapes while a delayed contraction travels along the soft foot.
  const point = (x: number, y: number) => {
    const head = Math.max(0, Math.min(1, (x - 9) / 18));
    const tail = Math.max(0, Math.min(1, (-x - 18) / 49));
    const middle = Math.max(0, 1 - Math.abs(x + 10) / 60);
    const rotatedX = 27 + Math.cos(pose.headTilt) * (x - 27) - Math.sin(pose.headTilt) * (y + 34);
    const rotatedY = -34 + Math.sin(pose.headTilt) * (x - 27) + Math.cos(pose.headTilt) * (y + 34);
    return [x + (pose.headReach + rotatedX - x) * head - pose.tailReach * tail,
      y + (pose.headBob + rotatedY - y) * head + pose.tailWag * tail ** 2 +
      pose.bellyWave * middle * (y > -10 ? 0.45 : 1)] as const;
  };
  const moveTo = (x: number, y: number) => ctx.moveTo(...point(x, y));
  const curveTo = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) =>
    ctx.bezierCurveTo(...point(x1, y1), ...point(x2, y2), ...point(x3, y3));

  const body = ctx.createLinearGradient(0, -50, 0, 3);
  body.addColorStop(0, "#e0f6ce");
  body.addColorStop(0.55, "#b8e5c1");
  body.addColorStop(1, light ? "#82bba5" : "#8ac9af");
  // The raised neck and long, scalloped foot keep the silhouette unmistakable.
  ctx.beginPath();
  moveTo(-67, -1);
  curveTo(-54, -4, -46, -18, -25, -17);
  curveTo(-2, -16, 22, -11, 27, -34);
  curveTo(28, -54, 59, -56, 65, -40);
  curveTo(74, -17, 54, -6, 35, -2);
  curveTo(13, 4 + pose.ripple, -13, -1 - pose.ripple, -28, 2);
  curveTo(-44, 4, -59, 5, -67, -1);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.beginPath();
  moveTo(-52, 0);
  curveTo(-29, 5 + pose.ripple, 9, -4 - pose.ripple, 40, -3);
  ctx.strokeStyle = "#e6f6d7";
  ctx.lineWidth = 2;
  ctx.stroke();

  // A fast, decaying bass vibration sits on top of the slower woofer squash.
  ctx.save();
  ctx.translate(-15 + pose.shellShift + pose.shellShakeX,
    -1 + pose.bellyWave * 0.4 + pose.shellShakeY - pose.shellThump * 8);
  ctx.rotate(pose.shellTilt + pose.shellShakeTilt);
  ctx.scale(pose.shellWidth, pose.shellHeight);
  ctx.translate(0, -30);
  const shell = ctx.createRadialGradient(-12, -15, 2, 2, 5, 38);
  shell.addColorStop(0, "#fff0d6");
  shell.addColorStop(0.48, "#f5c3a3");
  shell.addColorStop(1, "#d99286");
  ellipse(0, 0, 31, 30, shell);
  ctx.strokeStyle = "#b97970";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // An expanding rim and a bright diaphragm turn bass into a visible "boom".
  if (pose.shellThump > 0.02) {
    ctx.save();
    ctx.globalAlpha = pose.shellThump * (light ? 0.42 : 0.6);
    ctx.strokeStyle = light ? "#bc775c" : "#ffe1ad";
    ctx.lineWidth = 1.3 + pose.shellThump;
    ctx.beginPath();
    ctx.ellipse(0, 0, 32 + pose.shellThump * 6, 31 + pose.shellThump * 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(-pose.shellThump * 2, -pose.shellThump * 3);
  ctx.scale(1 + pose.shellThump * 0.12, 1 + pose.shellThump * 0.12);
  // An Archimedean spiral curls into the center, like a tiny cinnamon roll.
  ctx.beginPath();
  for (let i = 0; i <= 96; i++) {
    const angle = i / 96 * Math.PI * 4.6;
    const radius = 25 * (1 - i / 104);
    const x = Math.cos(angle + 0.5) * radius;
    const y = Math.sin(angle + 0.5) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = "#c78678";
  ctx.lineWidth = 3.3;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-2, -1, 25, 24, -0.2, Math.PI * 1.1, Math.PI * 1.53);
  ctx.strokeStyle = "#fff4df";
  ctx.lineWidth = 3;
  ctx.stroke();
  ellipse(-17, -16, 3.6, 2, "#fff8e7");
  if (pose.shellThump > 0.02) {
    ctx.save();
    ctx.globalAlpha = pose.shellThump * 0.45;
    ellipse(-1, -1, 8 + pose.shellThump * 3, 7 + pose.shellThump * 3, "#fff5d8");
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();

  ctx.save();
  ctx.translate(pose.headReach + 27, pose.headBob - 34);
  ctx.rotate(pose.headTilt);
  ctx.translate(-27, 34);
  // Stalks telescope, fan out and recoil independently on each channel.
  for (const [index, baseX] of [36, 56].entries()) {
    const feeler = index === 0 ? pose.leftFeeler : pose.rightFeeler;
    const tipX = baseX + feeler.tipX;
    const tipY = -46 + feeler.tipY;
    ctx.beginPath();
    ctx.moveTo(baseX, -46);
    ctx.quadraticCurveTo(baseX + feeler.tipX * 0.35 + feeler.bend, -46 + feeler.tipY * 0.55, tipX, tipY);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = "#ccecc5";
    ctx.lineWidth = 3;
    ctx.stroke();
    ellipse(tipX, tipY, 7.1 * (1 + feeler.eyePop * 0.13), 8 * pose.blink * (1 + feeler.eyePop * 0.18), "#fffef2");
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ellipse(tipX + 0.8 + pose.look, tipY + 1, 3.1, 4.2 * pose.blink, ink);
    if (pose.blink > 0.5) ellipse(tipX + pose.look, tipY - 0.8, 1.1, 1.3, "#ffffff");
    if (feeler.flash > 0.02) {
      ctx.save();
      ctx.globalAlpha = feeler.flash * 0.85;
      ctx.strokeStyle = light ? "#bc8354" : "#ffe1a3";
      ctx.lineWidth = 1.7;
      for (const angle of [-2.35, -1.55, -0.75]) {
        const radius = 12 + feeler.eyePop * 2;
        ctx.beginPath();
        ctx.moveTo(tipX + Math.cos(angle) * radius, tipY + Math.sin(angle) * radius);
        ctx.lineTo(tipX + Math.cos(angle) * (radius + 3.5), tipY + Math.sin(angle) * (radius + 3.5));
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ellipse(37, -28, 5, 2.5, "#efacaa");
  ellipse(61, -29, 4.2, 2.3, "#efacaa");
  if (pose.mouthOpen > 0.16) {
    // Round "ooh" and wider "ah" vowels follow the midrange envelope.
    const mouthWidth = 2.5 + pose.mouthOpen * (6 - pose.mouthRound * 2);
    const mouthHeight = 1.2 + pose.mouthOpen * (8 + pose.mouthRound * 2);
    ellipse(49, -27.5, mouthWidth, mouthHeight, ink);
    ctx.save();
    ctx.clip();
    ellipse(49.4, -27.5 + mouthHeight * 0.78, mouthWidth * 0.7, mouthHeight * 0.42, "#eeaaa9");
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.moveTo(44, -29);
    ctx.quadraticCurveTo(49, -23 - pose.smile * 2, 54, -30);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();

  // Three tiny freckles make the resting pose feel like a character, too.
  for (let i = 0; i < 3; i++) {
    const [x, y] = point(7 + i * 6, -9 - i % 2 * 2);
    ellipse(x, y, 1.4, 1, "#74ac94");
  }
  ctx.restore();
}
