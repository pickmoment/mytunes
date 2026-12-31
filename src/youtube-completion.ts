/** Detect a YouTube replay on the first clock sample back at the start. */
export class YouTubeCompletion {
  private tail?: { duration: number; rate: number };

  reset() { this.tail = undefined; }

  observe(time: number, duration: number, rate: number, state: number): boolean {
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0 ||
      !Number.isFinite(rate) || rate <= 0 || time < 0 || time > duration + 1 || ![1, 3].includes(state)) {
      this.reset();
      return false;
    }

    // Keep the start and end windows separate even for very short clips.
    const windowSeconds = Math.min(1, duration / 4);
    const wasNearEnd = this.tail?.duration === duration && this.tail.rate === rate;
    // Buffering can occur on either side of the wrap, before PLAYING resumes.
    this.tail = time >= duration - windowSeconds && (state === 1 || wasNearEnd)
      ? { duration, rate } : undefined;
    return wasNearEnd && time <= windowSeconds;
  }
}
