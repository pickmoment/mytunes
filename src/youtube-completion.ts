type Sample = { time: number; at: number; duration: number; rate: number; progress: number };
type Replay = { at: number; duration: number; rate: number; playing?: Sample };

/** Confirms an iframe replay only after a continuous tail and a progressing restart. */
export class YouTubeCompletion {
  private sample?: Sample;
  private replay?: Replay;

  reset() { this.sample = undefined; this.replay = undefined; }

  observe(time: number, duration: number, rate: number, state: number): boolean {
    const now = performance.now();
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0 ||
      !Number.isFinite(rate) || rate <= 0 || time < 0 || time > duration + 1 || ![1, 3].includes(state)) {
      this.reset();
      return false;
    }
    const previous = this.sample;
    if (this.replay) {
      const replay = this.replay;
      if (duration !== replay.duration || rate !== replay.rate || now - replay.at > 2000 || time > Math.min(2, duration / 4)) {
        this.reset();
      } else if (state === 1) {
        const playing = replay.playing;
        if (!playing) replay.playing = { time, at: now, duration, rate, progress: 0 };
        else if (now > playing.at && time - playing.time >= 0.1 &&
          time - playing.time <= (now - playing.at) / 1000 * rate + 0.15) {
          this.reset();
          return true;
        }
      }
      if (this.replay) return false;
    }
    if (previous && duration === previous.duration && rate === previous.rate) {
      const elapsed = (now - previous.at) / 1000;
      // Some clients never expose the fractional duration (80 for 79.101).
      // Treat integer metadata as a subsecond interval, still requiring a
      // natural tail, an actual reset, and progressing playback after reset.
      const earliestEnd = Number.isInteger(duration) ? Math.max(0, duration - 1) : duration;
      const remaining = Math.max(0, earliestEnd - previous.time);
      // A jump near the end is insufficient: require at least two seconds of
      // natural progress, enough elapsed time to finish, then an actual reset.
      if (elapsed > 0 && elapsed <= 1 && previous.progress >= Math.min(2, duration / 2) &&
        remaining >= 0 && remaining <= Math.min(1.5, 0.75 * rate) &&
        elapsed * rate >= remaining && time <= Math.min(0.75, duration / 4) && previous.time - time > duration / 2) {
        this.replay = { at: now, duration, rate };
        if (state === 1) this.replay.playing = { time, at: now, duration, rate, progress: 0 };
        this.sample = undefined;
        return false;
      }
      if (state === 1 && elapsed >= 0 && elapsed <= 1 && time >= previous.time &&
        time - previous.time <= elapsed * rate + 0.15) {
        this.sample = { time, at: now, duration, rate,
          progress: previous.progress + Math.min(time - previous.time, elapsed * rate) };
        return false;
      }
    }
    this.sample = state === 1 ? { time, at: now, duration, rate, progress: 0 } : undefined;
    return false;
  }
}
