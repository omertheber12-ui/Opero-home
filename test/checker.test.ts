import { describe, expect, it } from "vitest"
import { checkRun, factFromPass } from "../house/checker.js"
import { freezePlan } from "../house/plan.js"

const plan = freezePlan({
  end: "The fare is listed",
  steps: [{ id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" }],
})

describe("checkRun", () => {
  it("passes when the page contains doneWhen and the end", () => {
    const result = checkRun(plan, [{
      stepId: "s1", tool: "extract", url: "https://example.com/fare", result: "The fare is listed", pageText: "The fare is listed",
    }])
    expect(result).toEqual({ ok: true, evidence: "The fare is listed" })
    expect(factFromPass(plan, "The fare is listed", 5)).toEqual({ at: 5, end: "The fare is listed", evidence: "The fare is listed" })
  })

  it("fails when the end is not on the page", () => {
    expect(checkRun(plan, [{
      stepId: "s1", tool: "extract", url: "https://example.com", result: "fare", pageText: "fare shown",
    }])).toEqual({ ok: false, reason: "no-evidence" })
  })
})
