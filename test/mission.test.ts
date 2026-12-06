import { describe, expect, it } from "vitest"
import { blankMission, canStart, isLiveMission, withAborted } from "../src/domain/mission.js"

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

  it("an aborted mission is no longer live and has no question", () => {
    const waiting = { ...blankMission("m1", "go", 2), status: "waiting_on_user" as const, question: "Which?", questionReason: "fact" as const }
    expect(isLiveMission(waiting)).toBe(true)
    const aborted = withAborted(waiting)
    expect(isLiveMission(aborted)).toBe(false)
    expect(aborted.question).toBeNull()
    expect(aborted.questionReason).toBeNull()
  })
})
