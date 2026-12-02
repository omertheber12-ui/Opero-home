export const DEFAULT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.heic"
export const DEFAULT_MAX_FILES = 5
export const MAX_FILE_BYTES = 15 * 1024 * 1024
export const VOICE_AUTO_STOP_MS = 60_000

export type ComposerPhase = "empty" | "hasText" | "hasFiles" | "recording" | "sending"

export function deriveComposerPhase(
  text: string,
  fileCount: number,
  recording: boolean,
  sending: boolean,
): ComposerPhase {
  if (sending) return "sending"
  if (recording) return "recording"
  const trimmed = text.trim()
  if (trimmed.length > 0) return "hasText"
  if (fileCount > 0) return "hasFiles"
  return "empty"
}

export type RightControl = "mic" | "send" | "stop" | "hidden"

export function rightControl(phase: ComposerPhase, disabled: boolean): RightControl {
  if (phase === "recording") return "stop"
  if (disabled || phase === "sending") return phase === "sending" ? "hidden" : "mic"
  if (phase === "hasText" || phase === "hasFiles") return "send"
  return "mic"
}

export function isSendable(text: string, fileCount: number): boolean {
  return text.trim().length > 0 || fileCount > 0
}

export type FileValidationError = "tooMany" | "tooLarge"

export function validateFileBatch(
  currentCount: number,
  incoming: File[],
  maxFiles: number = DEFAULT_MAX_FILES,
  maxBytes: number = MAX_FILE_BYTES,
): { accepted: File[]; error?: FileValidationError } {
  if (currentCount >= maxFiles) {
    return { accepted: [], error: "tooMany" }
  }
  const room = maxFiles - currentCount
  const accepted: File[] = []
  for (const file of incoming) {
    if (accepted.length >= room) {
      return { accepted, error: "tooMany" }
    }
    if (file.size > maxBytes) {
      return { accepted, error: "tooLarge" }
    }
    accepted.push(file)
  }
  return { accepted }
}

export function formatVoiceTimer(ms: number): string {
  const totalSec = Math.floor(ms / 1000)
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${min}:${sec.toString().padStart(2, "0")}`
}

export function shouldAutoStopVoice(elapsedMs: number): boolean {
  return elapsedMs >= VOICE_AUTO_STOP_MS
}

export class NotImplementedError extends Error {
  constructor(message = "Not implemented") {
    super(message)
    this.name = "NotImplementedError"
  }
}