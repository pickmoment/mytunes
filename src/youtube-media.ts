import { YouTubeCompletion } from "./youtube-completion";

/** The common transport surface used by native audio and the YouTube iframe. */
export interface PlaybackMedia extends EventTarget {
  readonly dataset: { trackId?: string };
  currentTime: number;
  readonly duration: number;
  readonly readyState: number;
  readonly paused: boolean;
  readonly ended: boolean;
  volume: number;
  muted: boolean;
  playbackRate: number;
  play(): Promise<void>;
  pause(): void;
}

export interface YouTubeAPIPlayer {
  loadVideoById(options: { videoId: string; startSeconds: number; endSeconds?: number }): void;
  cueVideoById(options: { videoId: string; startSeconds: number; endSeconds?: number }): void;
  getVideoData(): { video_id?: string };
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  setPlaybackRate(rate: number): void;
  getPlaybackRate(): number;
  getAvailablePlaybackRates(): number[];
  destroy(): void;
}

export class YouTubeMedia extends EventTarget implements PlaybackMedia {
  readonly dataset: { trackId: string };
  private player?: YouTubeAPIPlayer;
  private time = 0;
  private length = 0;
  private state = -1;
  private wantsPlay = true;
  private level = 0.7;
  private silent = false;
  private rate = 1;
  private requestedRate = 1;
  private endEmitted = false;
  private invalidRange = false;
  private loadingVideo?: string;
  private pendingLoadSeek = false;
  private pendingLoadRate = false;
  private seeking?: { time: number; at: number };
  private durationConfirmed = false;
  private fullDuration = 0;
  private videoId?: string;
  private readonly completion = new YouTubeCompletion();
  readonly start: number;
  readonly stop?: number;
  errorMessage = "";

  constructor(trackId: string, start = 0, stop?: number) {
    super();
    if (!Number.isFinite(start) || start < 0 || (stop !== undefined && (!Number.isFinite(stop) || stop <= start)))
      throw new Error("YouTube 구간 시간이 올바르지 않습니다.");
    this.dataset = { trackId };
    this.start = start;
    this.stop = stop;
    if (stop !== undefined) this.length = stop - start;
  }
  // useSyncExternalStore needs the same snapshot until a media event publishes a change.
  get currentTime() { return this.time; }
  set currentTime(value: number) {
    this.completion.reset();
    this.time = Math.max(0, Math.min(value, this.length || Infinity));
    this.endEmitted = false;
    if (this.state === 0) this.state = 2;
    this.seeking = { time: this.start + this.time, at: Date.now() };
    if (this.loadingVideo) this.pendingLoadSeek = true;
    else this.player?.seekTo(this.seeking.time, true);
    this.emit("timeupdate");
  }
  get duration() { return this.length; }
  get readyState() { return this.player && !this.loadingVideo ? 4 : 0; }
  get paused() { return this.state !== 1 && this.state !== 3; }
  get ended() { return this.state === 0 || this.endEmitted; }
  get volume() { return this.level; }
  set volume(value: number) {
    this.level = value;
    this.player?.setVolume(value * 100);
  }
  get muted() { return this.silent; }
  set muted(value: boolean) {
    this.silent = value;
    if (value) this.player?.mute();
    else this.player?.unMute();
  }
  get playbackRate() { return this.rate; }
  get requestedPlaybackRate() { return this.requestedRate; }
  set playbackRate(value: number) {
    this.completion.reset();
    const previous = this.rate;
    this.requestedRate = value;
    this.rate = value;
    // YouTube accepts a discrete set of speeds, which varies by video.
    if (this.player && !this.loadingVideo) {
      const rates = this.player.getAvailablePlaybackRates();
      const nearest = rates.reduce((a, b) => Math.abs(b - value) < Math.abs(a - value) ? b : a, 1);
      this.rate = nearest;
      this.player.setPlaybackRate(nearest);
    }
    if (this.rate !== previous) this.emit("ratechange");
  }
  async play() {
    if (this.ended) this.currentTime = 0;
    else if (this.seeking?.at === Infinity) this.currentTime = this.time;
    this.wantsPlay = true;
    this.player?.playVideo();
  }
  pause() {
    this.completion.reset();
    this.wantsPlay = false;
    this.player?.pauseVideo();
  }
  attach(player: YouTubeAPIPlayer, videoId?: string) {
    this.completion.reset();
    this.player = player;
    this.videoId = videoId || player.getVideoData().video_id;
    this.volume = this.level;
    this.muted = this.silent;
    if (videoId) {
      this.loadingVideo = videoId;
      this.pendingLoadRate = true;
      this.seeking = { time: this.start + this.time, at: this.wantsPlay ? Date.now() : Infinity };
      const options = { videoId, startSeconds: this.start + this.time, ...(this.stop !== undefined ? { endSeconds: this.stop } : {}) };
      if (this.wantsPlay) player.loadVideoById(options);
      else player.cueVideoById(options);
      return;
    }
    this.playbackRate = this.requestedRate;
    if (this.start || this.time) {
      if (this.wantsPlay) this.currentTime = this.time;
      else this.seeking = { time: this.start + this.time, at: Infinity };
    }
    this.poll();
    if (this.wantsPlay) player.playVideo();
    else player.pauseVideo();
  }
  detach() { this.completion.reset(); this.player = undefined; this.loadingVideo = undefined; this.pendingLoadSeek = false; this.pendingLoadRate = false; }
  poll() {
    if (!this.player || this.loadingVideo || !this.ownsPlayer()) { this.completion.reset(); return; }
    const reportedDuration = this.player.getDuration();
    if (Number.isFinite(reportedDuration) && reportedDuration > 0) {
      // Before playback and during replay YouTube can round the duration,
      // e.g. 80 instead of the content's 79.101. Prefer the precise timeline
      // in either order; keeping the largest value makes its end unreachable.
      const roundedReport = Number.isInteger(reportedDuration) && Math.abs(this.fullDuration - reportedDuration) < 1;
      const preciseReport = Number.isInteger(this.fullDuration) && Math.abs(this.fullDuration - reportedDuration) < 1;
      const fullDuration = preciseReport ? reportedDuration : roundedReport ? this.fullDuration : Math.max(this.fullDuration, reportedDuration);
      this.fullDuration = fullDuration;
      if (this.start >= fullDuration) {
        this.invalidRange = true;
        if (!this.errorMessage) this.fail("구간 시작 시간이 영상 길이를 벗어납니다. 구간 시간을 다시 확인해 주세요.");
        return;
      }
      const duration = Math.min(this.stop ?? fullDuration, fullDuration) - this.start;
      // Keep the content timeline through shorter ad metadata, allowing only
      // the subsecond precision correction above to shorten a confirmed value.
      if (!this.durationConfirmed || duration !== this.length) {
        this.durationConfirmed = true;
        this.length = duration;
        this.emit("durationchange");
      }
    }
    const absoluteTime = this.player.getCurrentTime();
    if (!Number.isFinite(absoluteTime) || absoluteTime < 0 ||
      (this.stop === undefined && this.length > 0 && absoluteTime > this.start + this.length + 1)) { this.completion.reset(); return; }
    if (this.seeking) {
      if (Math.abs(absoluteTime - this.seeking.time) < 0.75 || Date.now() - this.seeking.at > 4000) this.seeking = undefined;
      else return;
    }
    if (this.endEmitted) return;
    const playing = this.state === 1 && this.wantsPlay;
    const matchingDuration = reportedDuration === this.fullDuration ||
      (Number.isInteger(reportedDuration) && Math.abs(this.fullDuration - reportedDuration) < 1);
    if (this.stop === undefined && this.start === 0 && this.wantsPlay && matchingDuration) {
      if (this.completion.observe(absoluteTime, this.length, this.rate, this.player.getPlayerState())) {
        this.finish();
        return;
      }
    } else this.completion.reset();
    if (this.start > 0 && this.state === 1 && absoluteTime < this.start - 0.1) {
      this.currentTime = 0;
      return;
    }
    this.time = Math.max(0, Math.min(absoluteTime - this.start, this.length || Infinity));
    this.emit("timeupdate");
    // A clock threshold alone never ends a full video. Segments have an
    // explicit boundary; full videos need ENDED or a confirmed natural replay.
    if (this.stop !== undefined && absoluteTime >= this.stop && playing) this.finish();
  }
  private finish() {
    if (this.endEmitted) return;
    this.completion.reset();
    this.endEmitted = true;
    this.state = 0;
    this.time = this.length;
    this.player?.pauseVideo();
    this.emit("timeupdate");
    this.emit("ended");
  }
  private ownsPlayer() {
    return !this.videoId || this.player?.getVideoData().video_id === this.videoId;
  }
  changeState(state: number) {
    if (!this.ownsPlayer()) return;
    if (this.loadingVideo) {
      // Old ENDED/PAUSED messages and metadata can arrive after loadVideoById.
      if (![1, 5].includes(state) || this.player?.getVideoData().video_id !== this.loadingVideo) return;
      this.loadingVideo = undefined;
      this.volume = this.level;
      this.muted = this.silent;
      if (this.pendingLoadSeek) { this.pendingLoadSeek = false; this.currentTime = this.time; }
      if (!this.wantsPlay && state !== 5) {
        this.player.pauseVideo();
        state = 2;
      } else if (this.wantsPlay && state === 5) this.player.playVideo();
    }
    if (this.pendingLoadRate && (state === 1 || state === 5)) { this.pendingLoadRate = false; this.playbackRate = this.requestedRate; }
    if (this.endEmitted) {
      // Queue/repeat controls explicitly seek or call play() to restart.
      // Ignore the iframe's own automatic replay after we have finished.
      if (state === 1) this.player?.pauseVideo();
      return;
    }
    if (state === 1 && this.seeking?.at === Infinity) this.currentTime = this.time;
    if (state === 1) this.wantsPlay = true;
    if (state === 0) {
      const time = this.player?.getCurrentTime();
      // Ignore late/advertisement ENDED notifications in the middle of the
      // content. Never advance a full video because its clock merely wrapped.
      if (!Number.isFinite(time) || this.length <= 0) return;
      const end = this.start + this.length;
      const atEnd = time! >= end - 0.5 && time! <= end + 1;
      const terminal = this.player?.getPlayerState() === 0;
      const rounded = Number.isInteger(this.fullDuration);
      // A rounded duration must not reject the real terminal ENDED event.
      // Require the live terminal state for this additional subsecond margin.
      const atRoundedEnd = rounded && terminal && time! >= end - 1 && time! <= end + 1;
      const resetAfterEnd = terminal && time! < 0.75 && this.time >= this.length - (rounded ? 1 : 0.5);
      if (!atEnd && !atRoundedEnd && !resetAfterEnd) return;
    }
    this.state = state;
    this.poll();
    if (state === 0 && this.seeking) return;
    if (this.endEmitted || this.invalidRange) return;
    if (state === 1) {
      this.errorMessage = "";
      this.emit("play");
      this.emit("playing");
    } else if (state === 0) this.finish();
    else if (state === 2 || state === -1 || state === 5) this.emit("pause");
  }
  changeRate() {
    if (!this.player || this.loadingVideo || !this.ownsPlayer()) return;
    this.completion.reset();
    const rate = this.player.getPlaybackRate();
    if (rate === this.rate) return;
    this.rate = this.requestedRate = rate;
    this.emit("ratechange");
  }
  fail(message: string) {
    this.completion.reset();
    this.errorMessage = message;
    this.wantsPlay = false;
    this.state = 2;
    this.emit("error");
  }
  private emit(name: string) { this.dispatchEvent(new Event(name)); }
}
