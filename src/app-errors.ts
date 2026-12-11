export type AppErrorCode = "audio-too-large" | "not-audio" | "playlist-not-found" | "metadata-timeout" | "audio-analysis-timeout" | "file-read-timeout" | "unsupported-audio" | "audio-validation-timeout" | "audio-validation-failed";

// Codes control behavior; messages can change independently for display.
export class AppError extends Error {
  constructor(readonly code: AppErrorCode, message: string) {
    super(message);
    this.name = "AppError";
  }
}
