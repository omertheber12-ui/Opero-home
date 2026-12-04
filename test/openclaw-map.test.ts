import { describe, expect, it } from "vitest"
import { activityFromToolEvent, pushActivity, threadFromHistoryMessages } from "../house/openclaw-map.js"

describe("openclaw-map", () => {
  it("maps user and assistant text messages into thread lines", () => {
    const thread = threadFromHistoryMessages([
      { role: "user", content: [{ type: "text", text: "exams this week" }] },
      { role: "assistant", content: [{ type: "text", text: "On it." }] },
    ])
    expect(thread).toEqual([
      { role: "user", text: "exams this week" },
      { role: "agent", text: "On it." },
    ])
  })

  it("builds a short activity crumb from a tool event name", () => {
    expect(activityFromToolEvent({ name: "browser", phase: "start", summary: "open portal" })).toBe(
      "browser: open portal",
    )
  })

  it("keeps at most 8 activity crumbs newest last", () => {
    const prior = ["a", "b", "c", "d", "e", "f", "g", "h"]
    expect(pushActivity(prior, "i")).toEqual(["b", "c", "d", "e", "f", "g", "h", "i"])
  })
})