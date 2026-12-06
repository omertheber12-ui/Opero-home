import { describe, expect, it } from "vitest"
import { AGENT_MAX_STEPS } from "../src/config.js"
import { blankMission, canStart, userEditsEnd, withPlan } from "../src/domain/mission.js"
import type { Step } from "../src/domain/types.js"

function step(overrides: Partial<Step> = {}): Step {
  return {
    id: "s1",
    text: "Open the page",
    site: "https://example.com",
    doneWhen: "The heading is visible",
    commit: false,
    status: "pending",
    pause: false,
    userPause: false,
    ...overrides,
  }
}

describe("mission rules", () => {
  it("refuses a second mission while one is running or waiting", () => {
    const running = blankMission("m1", "go", 2)
    running.status = "running"
    const waiting = { ...running, status: "waiting_on_user" as const }
    expect(canStart(running)).toBe(false)
    expect(canStart(waiting)).toBe(false)
    expect(canStart(null)).toBe(true)
    expect(canStart({ ...running, status: "done" })).toBe(true)
    expect(canStart({ ...running, status: "aborted" })).toBe(true)
    expect(canStart({ ...running, status: "blocked" })).toBe(true)
  })

  it("sets the end once", () => {
    const mission = withPlan(blankMission("m1", "go", 2), "heading visible", [step()])
    const rejected = withPlan(mission, "a different end", [step({ text: "other" })])
    const sameEnd = withPlan(mission, "heading visible", [step({ text: "other" })])
    expect(mission.end).toBe("heading visible")
    expect(rejected.end).toBe("heading visible")
    expect(rejected.steps[0]?.text).toBe("Open the page")
    expect(sameEnd.steps[0]?.text).toBe("other")
  })

  it("keeps a user pause when the agent clears it", () => {
    const mission = withPlan(blankMission("m1", "go", 2), "end", [step({ userPause: true, pause: true })])
    const updated = withPlan(mission, "end", [step({ pause: false, userPause: false })])
    expect(updated.steps[0]?.pause).toBe(true)
    expect(updated.steps[0]?.userPause).toBe(true)
  })

  it("lets the user replace the end", () => {
    const mission = withPlan(blankMission("m1", "go", 2), "old", [step()])
    expect(userEditsEnd(mission, "new").end).toBe("new")
  })

  it("gives each plan step a full agent run of budget", () => {
    const mission = { ...blankMission("m1", "go", 2), modelCalls: 1 }
    const planned = withPlan(mission, "end", [step(), step({ id: "s2" })])
    expect(planned.budget).toBe(1 + 2 * AGENT_MAX_STEPS)
  })

})
