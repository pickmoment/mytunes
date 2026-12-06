export type Groove = {
  duration: number;
  bands: [Float32Array, Float32Array, Float32Array];
  pulses: { time: number; strength: number }[];
};

// Lightweight energy bands for an expressive visual, rather than a PCM trace.
export function analyzeGroove(
  samples: Float32Array,
  sampleRate: number,
): Groove {
  const hop = Math.max(1, Math.round(sampleRate / 100));
  const count = Math.ceil(samples.length / hop);
  const bands: Groove["bands"] = [
    new Float32Array(count),
    new Float32Array(count),
    new Float32Array(count),
  ];
  const levels: number[] = [];
  const lowAlpha = 1 - Math.exp((-2 * Math.PI * 180) / sampleRate);
  const midAlpha = 1 - Math.exp((-2 * Math.PI * 1600) / sampleRate);
  let low = 0,
    upper = 0;
  for (let frame = 0; frame < count; frame++) {
    const end = Math.min(samples.length, (frame + 1) * hop);
    let bass = 0,
      mid = 0,
      high = 0,
      total = 0;
    for (let i = frame * hop; i < end; i++) {
      const sample = samples[i];
      low += lowAlpha * (sample - low);
      upper += midAlpha * (sample - upper);
      bass += low * low;
      mid += (upper - low) ** 2;
      high += (sample - upper) ** 2;
      total += sample * sample;
    }
    const length = end - frame * hop;
    bands[0][frame] = Math.sqrt(bass / length);
    bands[1][frame] = Math.sqrt(mid / length);
    bands[2][frame] = Math.sqrt(high / length);
    levels.push(Math.sqrt(total / length));
  }
  const reference = Math.max(
    0.01,
    levels.sort((a, b) => a - b)[Math.floor(count * 0.95)] ?? 0,
  );
  const seconds = hop / sampleRate;
  const flux = new Float32Array(count);
  for (let i = 1; i < count; i++) {
    const before = Math.max(0, i - 6);
    flux[i] =
      Math.max(0, bands[0][i] - bands[0][before]) * 1.5 +
      Math.max(0, bands[1][i] - bands[1][before]) * 0.8 +
      Math.max(0, bands[2][i] - bands[2][before]) * 0.35;
  }
  const fluxReference = Math.max(
    0.01,
    [...flux].sort((a, b) => a - b)[Math.floor(count * 0.98)] ?? 0,
  );
  const pulses: Groove["pulses"] = [];
  for (let i = 1; i < count - 1; i++) {
    if (
      flux[i] < Math.max(reference * 0.08, fluxReference * 0.25) ||
      flux[i] < flux[i - 1] ||
      flux[i] <= flux[i + 1]
    )
      continue;
    const pulse = {
      time: i * seconds,
      strength: Math.min(1, flux[i] / fluxReference),
    };
    const previousPulse = pulses[pulses.length - 1];
    if (previousPulse && pulse.time - previousPulse.time < 0.16) {
      if (pulse.strength > previousPulse.strength)
        pulses[pulses.length - 1] = pulse;
    } else pulses.push(pulse);
  }
  for (const band of bands) {
    let envelope = 0;
    for (let i = 0; i < band.length; i++) {
      const target = Math.min(1.3, band[i] / reference);
      const smoothing =
        1 - Math.exp(-seconds / (target > envelope ? 0.045 : 0.22));
      envelope += smoothing * (target - envelope);
      band[i] = envelope;
    }
  }
  return { duration: samples.length / sampleRate, bands, pulses };
}

export function grooveAt(
  groove: Groove | undefined,
  position: number,
): [number, number, number] {
  if (!groove || position < 0 || position >= groove.duration) return [0, 0, 0];
  return groove.bands.map((band) => {
    const at = (position / groove.duration) * band.length;
    const index = Math.floor(at);
    return (
      band[index] +
      ((band[index + 1] ?? band[index]) - band[index]) * (at - index)
    );
  }) as [number, number, number];
}

export function recentPulses(
  groove: Groove | undefined,
  now: number,
  window = 1.1,
) {
  const pulses = groove?.pulses ?? [];
  let low = 0,
    high = pulses.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (pulses[middle].time < now - window) low = middle + 1;
    else high = middle;
  }
  const result = [];
  for (let i = low; i < pulses.length && pulses[i].time <= now; i++)
    result.push(pulses[i]);
  return result;
}
