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
  errorMessage = "";

  constructor(trackId: string) {
    super();
    this.dataset = { trackId };
  }
  get currentTime() { return this.player?.getCurrentTime() ?? this.time; }
  set currentTime(value: number) {
    this.time = value;
    this.player?.seekTo(value, true);
    this.emit("timeupdate");
  }
  get duration() { return this.length; }
  get readyState() { return this.player ? 4 : 0; }
  get paused() { return this.state !== 1; }
  get ended() { return this.state === 0; }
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
  set playbackRate(value: number) {
    this.rate = value;
    // YouTube accepts a discrete set of speeds, which varies by video.
    if (this.player) {
      const rates = this.player.getAvailablePlaybackRates();
      const nearest = rates.reduce((a, b) => Math.abs(b - value) < Math.abs(a - value) ? b : a, 1);
      this.rate = nearest;
      this.player.setPlaybackRate(nearest);
      if (nearest !== value) this.emit("ratechange");
    }
  }
  async play() {
    this.wantsPlay = true;
    this.player?.playVideo();
  }
  pause() {
    this.wantsPlay = false;
    this.player?.pauseVideo();
  }
  attach(player: YouTubeAPIPlayer) {
    this.player = player;
    this.volume = this.level;
    this.muted = this.silent;
    this.playbackRate = this.rate;
    if (this.time) player.seekTo(this.time, true);
    this.poll();
    if (this.wantsPlay) player.playVideo();
    else player.pauseVideo();
  }
  detach() { this.player = undefined; }
  poll() {
    if (!this.player) return;
    const duration = this.player.getDuration();
    if (Number.isFinite(duration) && duration > 0 && duration !== this.length) {
      this.length = duration;
      this.emit("durationchange");
    }
    this.time = this.player.getCurrentTime();
    this.emit("timeupdate");
  }
  changeState(state: number) {
    const previous = this.state;
    this.state = state;
    this.poll();
    if (state === 1) {
      this.errorMessage = "";
      this.emit("play");
      this.emit("playing");
    } else if (state === 0 && previous !== 0) this.emit("ended");
    else if (state === 2 || state === -1 || state === 5) this.emit("pause");
  }
  changeRate() {
    if (!this.player) return;
    this.rate = this.player.getPlaybackRate();
    this.emit("ratechange");
  }
  fail(message: string) {
    this.errorMessage = message;
    this.wantsPlay = false;
    this.state = 2;
    this.emit("error");
  }
  private emit(name: string) { this.dispatchEvent(new Event(name)); }
}
