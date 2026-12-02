import { renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useVisualViewportKeyboard } from "./useVisualViewportKeyboard"

describe("useVisualViewportKeyboard", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("reports open when visual viewport shrinks", () => {
    vi.stubGlobal("visualViewport", {
      height: 400,
      offsetTop: 0,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: 800,
    })

    const { result } = renderHook(() => useVisualViewportKeyboard(true))
    expect(result.current.open).toBe(true)
    expect(result.current.bottomInset).toBe(400)
  })
})