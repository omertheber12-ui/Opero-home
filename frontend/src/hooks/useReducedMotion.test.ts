import { renderHook, act } from "@testing-library/react"
import { describe, expect, it, vi, afterEach } from "vitest"
import { useReducedMotion } from "./useReducedMotion"

function mockMatchMedia(matches: boolean) {
  const listeners = new Set<() => void>()
  const mql = {
    matches,
    media: "(prefers-reduced-motion: reduce)",
    addEventListener: (_type: string, fn: () => void) => {
      listeners.add(fn)
    },
    removeEventListener: (_type: string, fn: () => void) => {
      listeners.delete(fn)
    },
    dispatchChange(next: boolean) {
      Object.assign(mql, { matches: next })
      listeners.forEach((fn) => fn())
    },
  }
  vi.stubGlobal("matchMedia", () => mql)
  return mql
}

describe("useReducedMotion", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("reflects prefers-reduced-motion: reduce", () => {
    const mql = mockMatchMedia(true)
    const { result } = renderHook(() => useReducedMotion())
    expect(result.current).toBe(true)

    act(() => {
      mql.dispatchChange(false)
    })
    expect(result.current).toBe(false)
  })

  it("is false when the user has not requested reduced motion", () => {
    mockMatchMedia(false)
    const { result } = renderHook(() => useReducedMotion())
    expect(result.current).toBe(false)
  })
})