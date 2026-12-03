import { describe, expect, it } from "vitest"
import { parsePlan, planPrompt, revisePrompt } from "../house/planner.js"

const steps = [{ id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" }]

describe("planner", () => {
  it("parses a frozen plan", () => {
    expect(parsePlan({ end: "The fare is listed", steps })).toEqual({ end: "The fare is listed", steps })
  })

  it("puts the person's words in the write prompt", () => {
    expect(planPrompt("Find the fare", [])).toContain("Find the fare")
  })

  it("puts the current end in the revise prompt", () => {
    expect(revisePrompt("Skip Insurer C", { end: "The fare is listed", steps }, [])).toContain("Skip Insurer C")
    expect(revisePrompt("Skip Insurer C", { end: "The fare is listed", steps }, [])).toContain("The fare is listed")
  })
})
