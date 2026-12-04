import { describe, expect, it } from "vitest"
import { acceptViewState } from "../view-state.js"

describe("acceptViewState", () => {
  it("ignores non-state and wrong-type frames", () => {
    expect(acceptViewState(null)).toBeNull()
    expect(acceptViewState({ type: "mission", text: "x" })).toBeNull()
    expect(acceptViewState({ type: "pong" })).toBeNull()
  })

  it("coerces missing fields and keeps drawing the rest", () => {
    const state = acceptViewState({ type: "state" })
    expect(state).not.toBeNull()
    expect(state!.greeting).toBe("")
    expect(state!.homeLine).toBe("")
    expect(state!.needs).toBeNull()
    expect(state!.now).toBeNull()
    expect(state!.today).toEqual([])
    expect(state!.next).toBe("")
    expect(state!.thread).toEqual([])
    expect(state!.plan).toBeNull()
    expect(state!.phase).toBe("idle")
    expect(state!.driver).toBe("agent")
    expect(state!.screen).toEqual({ hidden: false, image: null, liveUrl: null })
  })

  it("keeps liveUrl when present on screen", () => {
    const state = acceptViewState({
      type: "state",
      screen: { hidden: false, liveUrl: "https://example.test/live" },
    })
    expect(state!.screen.liveUrl).toBe("https://example.test/live")
    expect(state!.screen.image).toBeNull()
  })
})