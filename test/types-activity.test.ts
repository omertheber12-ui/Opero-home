import { describe, expect, it } from "vitest"
import type { ViewState } from "../shared/types.js"

describe("ViewState activity", () => {
  it("allows optional activity string array on state", () => {
    const state: ViewState = {
      type: "state",
      greeting: "Hi",
      homeLine: "",
      needs: null,
      now: null,
      today: [],
      next: "",
      thread: [],
      plan: null,
      phase: "idle",
      driver: "agent",
      screen: { hidden: false, image: null },
      activity: ["opening portal", "reading calendar"],
    }
    expect(state.activity?.length).toBe(2)
  })
})
