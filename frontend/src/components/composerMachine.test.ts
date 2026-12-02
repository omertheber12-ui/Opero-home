import { describe, expect, it } from "vitest"
import {
  DEFAULT_MAX_FILES,
  MAX_FILE_BYTES,
  VOICE_AUTO_STOP_MS,
  deriveComposerPhase,
  formatVoiceTimer,
  rightControl,
  shouldAutoStopVoice,
  validateFileBatch,
} from "./composerMachine"

describe("composerMachine §9.3", () => {
  it("derives empty when no text or files", () => {
    expect(deriveComposerPhase("", 0, false, false)).toBe("empty")
  })

  it("derives hasText when text present", () => {
    expect(deriveComposerPhase("hello", 0, false, false)).toBe("hasText")
    expect(deriveComposerPhase("  hi  ", 2, false, false)).toBe("hasText")
  })

  it("derives hasFiles when only files", () => {
    expect(deriveComposerPhase("", 2, false, false)).toBe("hasFiles")
  })

  it("recording and sending override text/files", () => {
    expect(deriveComposerPhase("x", 1, true, false)).toBe("recording")
    expect(deriveComposerPhase("x", 1, false, true)).toBe("sending")
  })

  it("right control: mic when empty, send when text or files, stop when recording", () => {
    expect(rightControl("empty", false)).toBe("mic")
    expect(rightControl("hasText", false)).toBe("send")
    expect(rightControl("hasFiles", false)).toBe("send")
    expect(rightControl("recording", false)).toBe("stop")
  })

  it("disabled hides send but keeps mic", () => {
    expect(rightControl("hasText", true)).toBe("mic")
    expect(rightControl("hasFiles", true)).toBe("mic")
    expect(rightControl("sending", false)).toBe("hidden")
  })

  it("rejects when file count would exceed max", () => {
    const files = [new File(["a"], "a.pdf"), new File(["b"], "b.pdf")]
    const result = validateFileBatch(DEFAULT_MAX_FILES, files)
    expect(result.error).toBe("tooMany")
    expect(result.accepted).toHaveLength(0)
  })

  it("rejects file over 15 MB", () => {
    const big = new File([new Uint8Array(MAX_FILE_BYTES + 1)], "big.pdf")
    const result = validateFileBatch(0, [big])
    expect(result.error).toBe("tooLarge")
    expect(result.accepted).toHaveLength(0)
  })

  it("accepts files within limits", () => {
    const ok = new File(["x"], "ok.pdf")
    const result = validateFileBatch(0, [ok])
    expect(result.error).toBeUndefined()
    expect(result.accepted).toHaveLength(1)
  })

  it("formats voice timer as m:ss", () => {
    expect(formatVoiceTimer(0)).toBe("0:00")
    expect(formatVoiceTimer(65_000)).toBe("1:05")
  })

  it("auto-stops voice at 60s", () => {
    expect(shouldAutoStopVoice(VOICE_AUTO_STOP_MS - 1)).toBe(false)
    expect(shouldAutoStopVoice(VOICE_AUTO_STOP_MS)).toBe(true)
  })
})