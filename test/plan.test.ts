import { describe, expect, it } from "vitest"
import { freezePlan } from "../house/plan.js"
import { parseClientFrame } from "../shared/types.js"

describe("freezePlan", () => {
  it("copies the end and the steps", () => {
    const plan = freezePlan({
      end: "The fare is listed",
      steps: [{ id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" }],
    })
    expect(plan.end).toBe("The fare is listed")
    expect(plan.steps[0].id).toBe("s1")
  })
})

describe("parseClientFrame", () => {
  it("accepts the four joint-certificate ClientFrame variants", () => {
    expect(parseClientFrame(JSON.stringify({ type: "mission", text: "Find the fare" }))).toEqual({
      type: "mission",
      text: "Find the fare",
    })
    expect(parseClientFrame(JSON.stringify({ type: "steer", text: "Skip Insurer C" }))).toEqual({
      type: "steer",
      text: "Skip Insurer C",
    })
    expect(parseClientFrame(JSON.stringify({ type: "answer", action: "review" }))).toEqual({
      type: "answer",
      action: "review",
    })
    expect(parseClientFrame(JSON.stringify({ type: "driver", who: "user" }))).toEqual({
      type: "driver",
      who: "user",
    })
  })

  it("ignores bad frames per the joint certificate", () => {
    expect(parseClientFrame("not-json")).toBeNull()
    expect(parseClientFrame(JSON.stringify({ type: "vault" }))).toBeNull()
    expect(parseClientFrame(JSON.stringify({ type: "mission" }))).toBeNull()
    expect(parseClientFrame(JSON.stringify({ type: "answer", action: "maybe" }))).toBeNull()
  })
})
