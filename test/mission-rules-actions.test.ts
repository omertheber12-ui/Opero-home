import { describe, expect, it } from "vitest"
import { parseAgentAction } from "../src/mission-rules.js"

describe("AgentAction Stagehand vocab", () => {
  it("accepts stagehand_act", () => {
    expect(parseAgentAction({ type: "stagehand_act", instruction: "Go to example.com" })).toEqual({
      type: "stagehand_act",
      instruction: "Go to example.com",
    })
  })
  it("rejects legacy click", () => {
    expect(() => parseAgentAction({ type: "click", ref: 1, commit: false })).toThrow()
  })
})
