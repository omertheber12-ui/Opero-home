import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import Composer from "./Composer"
import { MAX_FILE_BYTES, VOICE_AUTO_STOP_MS, NotImplementedError } from "./composerMachine"

function wrap(ui: React.ReactElement) {
  return render(<I18nProvider>{ui}</I18nProvider>)
}

function mockMatchMedia(matches = false) {
  vi.stubGlobal("matchMedia", () => ({
    matches,
    media: "(prefers-reduced-motion: reduce)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

describe("Composer", () => {
  beforeEach(() => {
    mockMatchMedia(false)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("preserves #composer, #mission, and #send ids", () => {
    wrap(
      <Composer
        tone="light"
        placeholder="Type"
        onSend={vi.fn()}
      />,
    )
    expect(document.getElementById("composer")).toBeInTheDocument()
    expect(document.getElementById("mission")).toBeInTheDocument()
    const field = screen.getByPlaceholderText("Type")
    fireEvent.change(field, { target: { value: "hello" } })
    expect(document.getElementById("send")).toBeInTheDocument()
  })

  it("shows mic when empty and send when text is entered", () => {
    wrap(
      <Composer tone="light" placeholder="Type" onSend={vi.fn()} />,
    )
    expect(
      screen.getByRole("button", { name: catalog.en["a11y.record"] }),
    ).toBeInTheDocument()
    expect(document.querySelector("#send")).toHaveClass("sr-only")
    fireEvent.change(screen.getByPlaceholderText("Type"), { target: { value: "x" } })
    expect(document.querySelector("#send")).toHaveClass("composer-action--round")
    expect(screen.getByRole("button", { name: catalog.en["a11y.send"] })).toBeInTheDocument()
  })

  it("hides send and dims mic when disabled", () => {
    wrap(
      <Composer tone="light" placeholder="Type" disabled onSend={vi.fn()} />,
    )
    const mic = screen.getByRole("button", { name: catalog.en["a11y.record"] })
    expect(mic).toHaveClass("is-disabled")
    fireEvent.change(screen.getByPlaceholderText("Type"), { target: { value: "x" } })
    expect(document.querySelector("#send.composer-action--round")).not.toBeInTheDocument()
  })

  it("shows inline error for oversized file and does not attach", () => {
    wrap(
      <Composer tone="light" placeholder="Type" onSend={vi.fn()} />,
    )
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
    const big = new File([new Uint8Array(MAX_FILE_BYTES + 1)], "big.pdf")
    fireEvent.change(input, { target: { files: [big] } })
    expect(screen.getByRole("alert")).toHaveTextContent(catalog.en["composer.fileTooLarge"])
    expect(screen.queryByText("big.pdf")).not.toBeInTheDocument()
  })

  it("restores send failure copy when onSend rejects", async () => {
    const onSend = vi.fn().mockRejectedValue(new Error("fail"))
    wrap(<Composer tone="light" placeholder="Type" onSend={onSend} />)
    const field = screen.getByPlaceholderText("Type")
    fireEvent.change(field, { target: { value: "hi" } })
    fireEvent.click(screen.getByRole("button", { name: catalog.en["a11y.send"] }))
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(catalog.en["composer.sendFailed"])
    })
    expect(field).toHaveValue("hi")
  })

  it("shows NotImplemented when onVoice is missing and mic is pressed", async () => {
    wrap(<Composer tone="light" placeholder="Type" onSend={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: catalog.en["a11y.record"] }))
    expect(screen.getByRole("alert")).toHaveTextContent(catalog.en["composer.notImplemented"])
  })

  it("shows micDenied when getUserMedia rejects", async () => {
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getUserMedia: vi.fn().mockRejectedValue(new Error("denied")),
      },
    })
    wrap(
      <Composer
        tone="light"
        placeholder="Type"
        onSend={vi.fn()}
        onVoice={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: catalog.en["a11y.record"] }))
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(catalog.en["composer.micDenied"])
    })
  })

  describe("60s voice auto-stop", () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      mockMatchMedia(false)
      const stop = vi.fn()
      class MockMediaRecorder {
        state = "recording"
        ondataavailable: ((e: { data: Blob }) => void) | null = null
        onstop: (() => void) | null = null
        start = vi.fn(() => {
          this.ondataavailable?.({ data: new Blob(["a"]) })
        })
        stop = vi.fn(() => {
          this.state = "inactive"
          this.onstop?.()
        })
      }
      vi.stubGlobal("MediaRecorder", MockMediaRecorder)
      vi.stubGlobal("navigator", {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue({
            getTracks: () => [{ stop }],
          }),
        },
      })
    })

    it("auto-stops and calls onVoice at 60s", async () => {
      const onVoice = vi.fn()
      wrap(
        <Composer
          tone="light"
          placeholder="Type"
          onSend={vi.fn()}
          onVoice={onVoice}
        />,
      )
      fireEvent.click(screen.getByRole("button", { name: catalog.en["a11y.record"] }))
      await act(async () => {
        await vi.runOnlyPendingTimersAsync()
      })
      expect(screen.getByText(catalog.en["composer.listening"])).toBeInTheDocument()
      await act(async () => {
        vi.advanceTimersByTime(VOICE_AUTO_STOP_MS + 500)
        await Promise.resolve()
      })
      expect(onVoice).toHaveBeenCalledTimes(1)
      expect(onVoice.mock.calls[0]![0].durationMs).toBeGreaterThanOrEqual(VOICE_AUTO_STOP_MS)
    })
  })

  it("shows NotImplemented when onSend throws NotImplementedError", async () => {
    const onSend = vi.fn().mockRejectedValue(new NotImplementedError())
    wrap(<Composer tone="light" placeholder="Type" onSend={onSend} />)
    fireEvent.change(screen.getByPlaceholderText("Type"), { target: { value: "x" } })
    fireEvent.click(screen.getByRole("button", { name: catalog.en["a11y.send"] }))
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(catalog.en["composer.notImplemented"])
    })
  })
})