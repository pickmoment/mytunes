import { snailPose } from "./snail-motion";
import { recentPulses, type Groove } from "./groove";
import { grooveMotion, type GrooveVisualOptions } from "./groove-motion";

// A separate silhouette based on the user's drawing: tall face on the left,
// bare curved feelers, a simple spiral on the right, and a shared ground line.
export function sketchSnailPose(left: Groove | undefined, right: Groove | undefined, time: number, scale: number) {
  const motion = snailPose(left, right, time, scale);
  return {
    reach: -motion.headReach * 0.55,
    lift: motion.headBob * 0.5,
    tilt: -motion.headTilt * 0.65,
    crawl: motion.crawl * 5,
    belly: motion.bellyWave * 0.5,
    mouth: motion.mouthOpen,
    round: motion.mouthRound,
    blink: motion.blink,
    shellX: motion.shellShift * 0.5 + motion.shellShakeX * 0.75,
    shellY: -motion.shellThump * 5 + motion.shellShakeY * 0.75,
    shellWidth: motion.shellWidth,
    shellHeight: motion.shellHeight,
    shellTilt: motion.shellTilt + motion.shellShakeTilt,
    thump: motion.shellThump,
    feelers: [motion.leftFeeler, motion.rightFeeler].map((feeler, i) => ({
      baseX: -22 + i * 14,
      length: 10 + feeler.length * 0.7,
      lean: 7 + feeler.tipX * 0.45,
      bend: feeler.bend * 0.6,
      flash: feeler.flash,
    })),
  };
}

export function sketchSnailLayout(width: number, height: number) {
  const tall = width < 200 && height > width * 0.65;
  const sideWidth = width * (tall ? 0.42 : 0.26);
  const leadWidth = width * (tall ? 0.64 : 0.48);
  const sideHeight = height * (tall ? 0.67 : 0.84);
  const sideSize = tall ? 0.78 : 0.86;
  const sideCenter = width * (tall ? 0.28 : 0.29);
  // The lead stands forward on a lower baseline. Smaller backing dancers sit
  // behind either shoulder and face inward, including on the mobile stage.
  return [
    { x: sideCenter - sideWidth / 2, y: 0, width: sideWidth, height: sideHeight, size: sideSize, delay: 0.09, opacity: 0.96, mirror: true },
    { x: (width - leadWidth) / 2, y: 0, width: leadWidth, height, size: 1, delay: 0, opacity: 1, mirror: false },
    { x: width - sideCenter - sideWidth / 2, y: 0, width: sideWidth, height: sideHeight, size: sideSize, delay: 0.16, opacity: 0.96, mirror: false },
  ];
}

export function sketchStageLights(left: Groove | undefined, right: Groove | undefined, time: number,
  width: number, height: number, scale: number, light = false) {
  const ended = time >= Math.max(left?.duration ?? 0, right?.duration ?? 0);
  const gain = ended ? 0 : Math.sqrt(Math.max(0, Math.min(1, scale)));
  return sketchSnailLayout(width, height).map((slot, i) => {
    const lead = i === 1;
    const channel = i === 0 ? left ?? right : i === 2 ? right ?? left : undefined;
    const a = channel ?? left, b = channel ?? right;
    const sampleTime = Math.max(0, time - (lead ? 0 : i === 0 ? 0.035 : 0.08));
    const motion = grooveMotion(a, b, sampleTime, 1);
    const power = Math.max(0, Math.min(1, (motion.energy - 0.09) / 0.45)) * gain;
    const envelope = (signal: Groove | undefined) => recentPulses(signal, sampleTime, 0.7)
      .filter(pulse => pulse.strength >= 0.3)
      .reduce((peak, pulse) => {
        const age = sampleTime - pulse.time;
        return Math.max(peak, pulse.strength * Math.exp(-Math.max(0, age - 0.12) * 6));
      }, 0);
    // Onsets drive a held light cue directly; a short, volume-attenuated spring
    // made the old lighting changes almost invisible at normal listening levels.
    const pulse = Math.max(envelope(a), envelope(b)) * power;
    const clock = power > 0 ? time : 0;
    const center = slot.x + slot.width / 2 +
      slot.width * (Math.sin(clock * 1.6 + i * 1.8) * power * 0.18 + motion.direction * pulse * 0.12);
    const source = width * [0.2, 0.5, 0.8][i] + Math.sin(clock * 2 + i * 2.1) * power * width * 0.13 +
      motion.direction * pulse * width * 0.1;
    const hue = [205, 40, 280][i] + Math.sin(clock * 0.9 + i) * power * 40 + motion.direction * pulse * 35;
    return {
      center, source, floor: slot.y + slot.height * 0.9,
      radius: slot.width * (lead ? 0.32 : 0.4) * (1 + pulse * 0.7),
      brightness: Math.min(light ? 0.14 : 0.17,
        (lead ? 0.013 : 0.009) + power * 0.016 + pulse * (lead ? 0.14 : 0.11)),
      color: `hsl(${hue} ${light ? 34 : 46}% ${light ? 55 : 82}%)`,
      glow: 1 + pulse * 1.5,
    };
  });
}

function drawSketchStage(options: GrooveVisualOptions) {
  const { context: ctx, width, height, left, right, time, scale, light } = options;
  const lights = sketchStageLights(left, right, time, width, height, scale, light);
  // Paint the light behind the ink, keeping the small backing dancers crisp.
  for (const i of [0, 2, 1]) {
    const { center, source, floor, radius, brightness, color, glow: floorGlow } = lights[i];
    const lead = i === 1;
    ctx.save();
    ctx.globalAlpha *= brightness * (light ? 0.8 : 1);
    const beam = ctx.createLinearGradient(source, -height * 0.1, center, floor);
    beam.addColorStop(0, "transparent");
    beam.addColorStop(0.2, color);
    beam.addColorStop(0.82, color);
    beam.addColorStop(1, "transparent");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(source - width * 0.012, -height * 0.08);
    ctx.lineTo(center - radius, floor);
    ctx.quadraticCurveTo(center, floor + height * 0.06, center + radius, floor);
    ctx.lineTo(source + width * 0.012, -height * 0.08);
    ctx.closePath();
    ctx.fill();
    const glow = ctx.createRadialGradient(center, floor, 0, center, floor, radius);
    glow.addColorStop(0, color);
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.globalAlpha = Math.min(0.2, ctx.globalAlpha * 1.15);
    ctx.beginPath();
    ctx.ellipse(center, floor, radius, Math.max(2, height * (lead ? 0.035 : 0.025) * floorGlow), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawSketchSnail(options: GrooveVisualOptions) {
  const { context, width, height, left, right, time, scale } = options;
  if (width <= 0 || height <= 0) return;
  const ended = (!left || time >= left.duration) && (!right || time >= right.duration);
  const slots = sketchSnailLayout(width, height);
  drawSketchStage(options);
  for (const i of [0, 2, 1]) {
    const slot = slots[i];
    const channel = i === 0 ? left ?? right : i === 2 ? right ?? left : undefined;
    context.save();
    context.translate(slot.x, slot.y);
    context.globalAlpha *= slot.opacity;
    if (slot.mirror) {
      context.translate(slot.width, 0);
      context.scale(-1, 1);
    }
    drawSketchSnailCharacter({ ...options,
      left: channel ?? left, right: channel ?? right,
      time: Math.max(0, time - slot.delay), scale: ended ? 0 : scale,
      width: slot.width, height: slot.height,
    }, slot.size);
    context.restore();
  }
}

function drawSketchSnailCharacter({ context: ctx, left, right, time, width, height, color, scale, light = false }: GrooveVisualOptions, size: number) {
  if (width <= 0 || height <= 0) return;
  const pose = sketchSnailPose(left, right, time, scale);
  const unit = Math.min(width / 200, height / 156) * size;
  const ink = light ? "#35433d" : "#e3edda";
  const headPoint = (x: number, y: number) => ({
    x: -5 + pose.reach + Math.cos(pose.tilt) * (x + 5) - Math.sin(pose.tilt) * (y + 29),
    y: -29 + pose.lift + Math.sin(pose.tilt) * (x + 5) + Math.cos(pose.tilt) * (y + 29),
  });
  const bodyPoint = (x: number, y: number) => {
    const head = headPoint(x, y);
    const weight = Math.min(1, Math.max(0, -y / 40));
    return [x + (head.x - x) * weight, y + (head.y - y) * weight + pose.belly * (1 - weight)] as const;
  };
  ctx.save();
  ctx.translate(width / 2 + pose.crawl * unit, height * 0.9);
  ctx.scale(unit, unit);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3.6, 1.2 / unit);

  // The baseline is part of the drawing rather than a filled cartoon body.
  ctx.save();
  ctx.globalAlpha = light ? 0.3 : 0.27;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-78, 1);
  ctx.bezierCurveTo(-28, -0.5, 31, 0.8, 75, 0);
  ctx.stroke();
  ctx.restore();

  // One continuous arch gives the face its tall, slightly lopsided shape.
  ctx.beginPath();
  ctx.moveTo(...bodyPoint(-42, 0));
  ctx.bezierCurveTo(...bodyPoint(-45, -23), ...bodyPoint(-28, -55), ...bodyPoint(-12, -55));
  ctx.bezierCurveTo(...bodyPoint(1, -56), ...bodyPoint(1, -25), ...bodyPoint(3, 0));
  ctx.stroke();

  ctx.save();
  ctx.translate(22 + pose.shellX, pose.shellY);
  ctx.rotate(pose.shellTilt);
  ctx.scale(pose.shellWidth, pose.shellHeight);
  ctx.translate(-22, 0);
  if (pose.thump > 0.05) {
    ctx.save();
    ctx.globalAlpha = pose.thump * 0.3;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(25, -22, 28 + pose.thump * 5, 27 + pose.thump * 5, 0, -Math.PI * 0.95, Math.PI * 0.05);
    ctx.stroke();
    ctx.restore();
  }
  // Keep the single loose curl from the reference, with its open lower edge.
  ctx.beginPath();
  ctx.moveTo(2, -28);
  ctx.bezierCurveTo(20, -55, 52, -43, 48, -19);
  ctx.bezierCurveTo(46, -4, 35, 3, 23, 0);
  ctx.bezierCurveTo(10, -4, 10, -22, 20, -24);
  ctx.bezierCurveTo(30, -27, 33, -10, 24, -8);
  ctx.stroke();
  ctx.restore();

  // Face, feelers and mouth turn together, without adding eyes at the tips.
  ctx.save();
  ctx.translate(-5 + pose.reach, -29 + pose.lift);
  ctx.rotate(pose.tilt);
  ctx.translate(5, 29);
  for (const [i, feeler] of pose.feelers.entries()) {
    const tipX = feeler.baseX + feeler.lean;
    const tipY = -52 - feeler.length;
    ctx.beginPath();
    ctx.moveTo(feeler.baseX, -52);
    ctx.bezierCurveTo(feeler.baseX + 5 + feeler.bend, -59,
      tipX + 4 + feeler.bend, tipY + feeler.length * 0.4, tipX, tipY);
    ctx.stroke();
    // Two little handwritten marks echo the antenna accents in the sketch.
    ctx.save();
    ctx.globalAlpha = 0.35 + feeler.flash * 0.65;
    if (feeler.flash > 0.05) ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2.4, 0.9 / unit);
    for (let j = 0; j < 2; j++) {
      const x = tipX + (i === 0 ? -9 - j * 5 : 9 + j * 5);
      ctx.beginPath();
      ctx.moveTo(x, tipY - 3 + j * 2);
      ctx.lineTo(x + (i === 0 ? 1 : -1), tipY - 7 + j * 2 - feeler.flash * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.lineWidth = Math.max(2.8, 1 / unit);
  for (const [x, y] of [[-31, -45], [-8, -45]]) {
    ctx.beginPath();
    ctx.moveTo(x - 2.5, y - 1);
    ctx.quadraticCurveTo(x - 1, y + 3 * pose.blink, x + 2, y + 3 * pose.blink);
    ctx.stroke();
  }
  if (pose.mouth > 0.2) {
    ctx.beginPath();
    ctx.ellipse(-22, -30, 3 + pose.mouth * (3.2 - pose.round),
      1.5 + pose.mouth * 6.5, -0.12, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-29, -33);
    ctx.lineTo(-25, -27);
    ctx.quadraticCurveTo(-20, -28, -16, -32);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}
