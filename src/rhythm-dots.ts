import { grooveMotion, type GrooveVisualOptions } from "./groove-motion";
import { recentPulses, type Groove } from "./groove";

function random(seed: number) {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

type Burst = { age: number; strength: number; seed: number; baseRadius: number };

export function rhythmRowWave(left: Groove | undefined, right: Groove | undefined, time: number, row: number, columns: number, scale: number) {
  const motion = grooveMotion(left, right, time, scale);
  const band = [motion.bass, motion.mid, motion.treble][row];
  const channels = left === right ? [left] : [left, right];
  const attacks = channels.map(signal => recentPulses(signal, time, 1.6));
  return Array.from({ length: columns }, (_, column) => {
    const u = column / (columns - 1);
    const travel = row % 2 ? 1 - u : u;
    let response = 0;
    for (const pulses of attacks) {
      for (const pulse of pulses) {
        const age = time - pulse.time - travel * 0.36 - row * 0.045;
        if (age < 0 || age > 0.9) continue;
        response += Math.sin(age * Math.PI * 2 / 0.45) * Math.exp(-age * 3.8) *
          (1 - Math.exp(-age * 35)) * pulse.strength / channels.length;
      }
    }
    // A quiet undulation carries sustained notes; actual attacks send a larger
    // crest along the row, followed by a smaller trough and a gradual release.
    const flow = Math.sin(travel * Math.PI * 2 - time * 4.2 + row * 0.9) * 0.15;
    return -(flow + Math.tanh(response * 1.5) * 0.7) * band;
  });
}

export function dotBurstParticles(dot: { x: number; y: number; burst?: Burst }, width: number, height: number) {
  const burst = dot.burst;
  if (!burst || burst.age < 0.065 || burst.age >= 0.565) return [];
  const progress = (burst.age - 0.065) / 0.5;
  const unit = Math.min(width / (width < 160 ? 9 : 11), height / 6);
  const count = width < 160 ? 6 : 8;
  return Array.from({ length: count }, (_, i) => {
    const angle = i / count * Math.PI * 2 + burst.seed;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const radius = Math.max(0.45, burst.baseRadius * (0.2 + random(burst.seed + i) * 0.1)) * (1 - progress * 0.45);
    const gravity = unit * 0.2 * progress ** 2;
    const roomX = (dx >= 0 ? width - dot.x - radius : dot.x - radius) / Math.max(0.001, Math.abs(dx));
    const roomY = (dy >= 0 ? height - dot.y - radius - unit * 0.2 : dot.y - radius) / Math.max(0.001, Math.abs(dy));
    const reach = Math.max(0, Math.min(roomX, roomY, unit * (0.7 + random(burst.seed + i + 17) * 0.45)));
    const distance = reach * (1 - (1 - progress) ** 3);
    return {
      x: dot.x + dx * distance,
      y: dot.y + dy * distance + gravity,
      radius,
      alpha: (1 - progress) ** 1.3 * burst.strength,
      angle,
    };
  });
}

export function rhythmDots(left: Groove | undefined, right: Groove | undefined, time: number, width: number, height: number, scale: number) {
  const motion = grooveMotion(left, right, time, scale);
  const columns = width < 160 ? 7 : 9;
  const count = columns * 3;
  const unit = Math.min(width / (columns + 2), height / 6);
  const clock = motion.energy > 0 ? time : 0;
  const channels = [left ?? right, right ?? left];
  const channelMotion = channels.map(signal => grooveMotion(signal, signal, time, scale));
  const attacks = channels.map(signal => recentPulses(signal, time, 1.25));
  const rowWaves = [0, 1, 2].map(row => rhythmRowWave(left, right, time, row, columns, scale));
  return Array.from({ length: count }, (_, i) => {
    const seed = i * 37.31 + 7;
    const phase = random(seed) * Math.PI * 2;
    const column = i % columns;
    const row = Math.floor(i / columns);
    const channel = i % 2;
    const local = channelMotion[channel];
    const band = [local.bass, local.mid, local.treble][row];
    const activity = local.energy * 0.35 + band * 0.65;
    const delay = random(seed + 1) * 0.16;
    const duration = 0.25 + random(seed + 2) * 0.3;
    let jump = 0, sideStep = 0, push = 0;
    for (const pulse of attacks[channel]) {
      // Each dot answers a different subset of attacks, with its own takeoff
      // delay, flight duration and small landing bounce. No frame-based state.
      if (random(seed + pulse.time * 71) < 0.28) continue;
      const age = time - pulse.time - delay;
      if (age < 0) continue;
      const flight = age < duration ? Math.sin(age / duration * Math.PI) ** 0.8 : 0;
      const landing = age >= duration && age < duration + 0.18
        ? Math.sin((age - duration) / 0.18 * Math.PI) * 0.27 : 0;
      const bounce = (flight + landing) * pulse.strength;
      jump += bounce;
      sideStep += bounce * (random(seed + pulse.time * 53) - 0.5);
      push += bounce * (random(seed + pulse.time * 29) - 0.5);
    }
    jump = Math.min(1.4, jump) * activity;
    sideStep = Math.max(-1, Math.min(1, sideStep)) * activity;
    push = Math.max(-1, Math.min(1, push)) * activity;
    const depth = activity > 0 ? Math.max(-0.95, Math.min(0.95,
      (random(seed + 3) - 0.5) * 0.9 * activity +
      Math.sin(clock * (0.8 + random(seed + 4) * 0.6) + phase) * activity * 0.65 + push * 0.65)) : 0;
    const perspective = 1 / (1 - depth * 0.43);
    // Keep the original three-row formation. Depth and bounce stay local to
    // each grid anchor, while the whole formation only breathes slightly.
    const anchorX = (column - (columns - 1) / 2) * unit;
    const anchorY = (row - 1) * unit * 1.1;
    const spread = 1 + motion.bass * 0.045 + motion.spring * 0.045;
    const driftX = Math.sin(clock * (0.9 + random(seed + 6) * 0.5) + phase) * activity * unit * 0.2;
    const driftY = Math.cos(clock * (1.1 + random(seed + 7) * 0.6) + phase) * activity * unit * 0.1;
    const baseRadius = Math.max(0.6, unit * (0.105 + activity * (0.04 + random(seed + 8) * 0.09)) * perspective);
    const pulse = activity > 0 ? attacks[channel].filter(pulse => {
      const age = time - pulse.time - random(seed + 11) * 0.055;
      return pulse.strength >= 0.65 && age >= 0 && age < 0.65 && random(seed + pulse.time * 97) < 0.3;
    }).at(-1) : undefined;
    const burst: Burst | undefined = pulse ? {
      age: time - pulse.time - random(seed + 11) * 0.055,
      strength: pulse.strength * activity,
      seed: seed + pulse.time * 41,
      baseRadius,
    } : undefined;
    let pop = 1;
    if (burst) {
      const age = burst.age;
      if (age < 0.065) pop = 1 + Math.sin(age / 0.065 * Math.PI / 2) * 0.9;
      else if (age < 0.18) pop = Math.max(0.25, 1.9 * (1 - (age - 0.065) / 0.115));
      else {
        const recovery = Math.min(1, (age - 0.18) / 0.47);
        pop = 0.25 + recovery * recovery * (3 - 2 * recovery) * 0.75;
      }
    }
    const radius = Math.min(unit * 0.46, baseRadius * pop);
    const x = width / 2 + anchorX * (spread + (perspective - 1) * 0.08) +
      driftX + sideStep * unit * 0.25 + motion.balance * unit * 0.12;
    const rowY = height / 2 + anchorY;
    const waveOffset = anchorY * (spread - 1 + (perspective - 1) * 0.08) + driftY + rowWaves[row][column] * unit;
    const hop = jump * unit * (0.25 + random(seed + 9) * 0.18);
    // Let each row bend without losing its original lane or clipping on mobile.
    const shadowY = rowY + unit * 0.82 * Math.tanh(waveOffset / (unit * 0.82));
    const y = rowY + unit * 0.82 * Math.tanh((waveOffset - hop) / (unit * 0.82));
    return {
      id: i, x, y, radius, depth, shadowY, burst,
      stretch: 1 + jump * 0.35,
      shadowAlpha: activity * (0.13 - Math.min(1, jump) * 0.08),
      alpha: Math.min(1, 0.28 + (depth + 1) * 0.18 + activity * 0.3),
      sparkle: (0.5 + 0.5 * Math.sin(clock * (9 + random(seed + 10) * 8) + phase)) ** 8 * local.treble,
      row,
    };
  }).sort((a, b) => a.depth - b.depth);
}

export function drawRhythmDots({ context, left, right, time, width, height, scale, light = false }: GrooveVisualOptions) {
  if (width <= 0 || height <= 0) return;
  context.save();
  const palette = light
    ? [
      [["#238b76", "#205044"], ["#258e99", "#205160"], ["#328bc0", "#23466b"]],
      [["#6554c5", "#34296e"], ["#7954cd", "#422870"], ["#565fc4", "#2c326d"]],
      [["#b58c17", "#695013"], ["#c58b22", "#724b17"], ["#d17d2b", "#78441a"]],
    ]
    : [
      [["#6edfb8", "#1b5a4e"], ["#69d9d4", "#205965"], ["#79c9ed", "#294e78"]],
      [["#a895ff", "#42357d"], ["#b58aff", "#50317e"], ["#929fff", "#343d7b"]],
      [["#f5d54e", "#7e6419"], ["#ffc44e", "#86591d"], ["#ffab52", "#8b4d20"]],
    ];
  // Keep each row in one color family, with stable neighboring hues per dot.
  // Trails and burst particles inherit the same colors as their source dot.
  const colorsFor = (dot: { id: number; row: number }) => palette[dot.row][(dot.id * 2 + dot.row) % 3];
  const dots = rhythmDots(left, right, time, width, height, scale);
  const active = grooveMotion(left, right, time, scale).energy > 0;
  for (const dot of dots) {
    context.fillStyle = light ? "#263a41" : "#010908";
    context.globalAlpha = dot.shadowAlpha;
    context.beginPath();
    context.ellipse(dot.x, dot.shadowY + dot.radius * 1.6, dot.radius * 1.25, dot.radius * 0.35, 0, 0, Math.PI * 2);
    context.fill();
  }
  if (active) {
    for (const dot of rhythmDots(left, right, time - 0.055, width, height, scale)) {
      context.fillStyle = colorsFor(dot)[0];
      context.globalAlpha = dot.alpha * 0.065;
      context.beginPath();
      context.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2);
      context.fill();
    }
  }
  for (const dot of dots) {
    const [tint, shade] = colorsFor(dot);
    if (dot.burst) {
      const progress = (dot.burst.age - 0.065) / 0.5;
      if (progress >= 0 && progress < 1) {
        context.strokeStyle = tint;
        context.globalAlpha = (1 - progress) ** 2 * dot.burst.strength * 0.85;
        context.lineWidth = Math.max(0.7, dot.burst.baseRadius * 0.23 * (1 - progress));
        context.beginPath();
        context.arc(dot.x, dot.y, Math.min(width * 0.075, dot.burst.baseRadius * (1.3 + progress * 4)), 0, Math.PI * 2);
        context.stroke();
      }
      for (const particle of dotBurstParticles(dot, width, height)) {
        context.globalAlpha = particle.alpha;
        context.fillStyle = tint;
        context.beginPath();
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = light ? tint : "#ecfff7";
        context.globalAlpha = particle.alpha * 0.6;
        context.lineWidth = Math.max(0.5, particle.radius * 0.65);
        context.beginPath();
        context.moveTo(particle.x, particle.y);
        context.lineTo(particle.x - Math.cos(particle.angle) * particle.radius * 2,
          particle.y - Math.sin(particle.angle) * particle.radius * 2);
        context.stroke();
      }
    }
    const sphere = context.createRadialGradient(dot.x - dot.radius * 0.3, dot.y - dot.radius * 0.35, dot.radius * 0.05,
      dot.x, dot.y, dot.radius * 1.1);
    sphere.addColorStop(0, light ? "#f4fffa" : "#e4fff6");
    sphere.addColorStop(0.32, tint);
    sphere.addColorStop(1, shade);
    context.fillStyle = sphere;
    context.globalAlpha = dot.alpha;
    const stretch = Math.sqrt(dot.stretch);
    context.beginPath();
    context.ellipse(dot.x, dot.y, dot.radius / stretch, dot.radius * stretch, 0, 0, Math.PI * 2);
    context.fill();
    if (dot.sparkle > 0.2 && dot.depth > 0) {
      context.fillStyle = tint;
      context.globalAlpha = dot.sparkle * (light ? 0.07 : 0.12);
      context.beginPath();
      context.arc(dot.x, dot.y, dot.radius * 1.8, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();
}
