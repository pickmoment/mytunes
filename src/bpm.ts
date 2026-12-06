/** Onset-envelope autocorrelation. Returns an estimate, never an exact musical tempo. */
export function estimateBpm(
  samples: Float32Array,
  sampleRate: number,
): number | undefined {
  const hop = Math.max(1, Math.round(sampleRate / 200));
  const frames = Math.floor(samples.length / hop);
  if (frames < 1000) return undefined;
  const envelope = new Float32Array(frames);
  let previous = 0,
    energySum = 0;
  for (let i = 0; i < frames; i++) {
    let energy = 0;
    for (let j = 0; j < hop; j++) energy += samples[i * hop + j] ** 2;
    energy = Math.sqrt(energy / hop);
    envelope[i] = Math.max(0, energy - previous);
    previous = energy * 0.6 + previous * 0.4;
    energySum += envelope[i] ** 2;
  }
  if (energySum < 0.00001) return undefined;
  const rate = sampleRate / hop;
  let bestScore = 0,
    bestBpm = 0;
  for (let bpm = 60; bpm <= 190; bpm += 0.25) {
    const lag = Math.round((rate * 60) / bpm);
    let score = 0;
    for (let i = lag; i < frames; i++) score += envelope[i] * envelope[i - lag];
    score /= energySum;
    // Prefer the fundamental beat over its slower multiples when scores tie.
    score *= 1 + bpm * 0.0001;
    if (score > bestScore) {
      bestScore = score;
      bestBpm = (rate * 60) / lag;
    }
  }
  return bestScore > 0.08 ? Math.round(bestBpm) : undefined;
}
