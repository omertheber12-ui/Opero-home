import { describe, expect, it } from "vitest"
import type { ViewState } from "../../shared/types.js"
import { shouldClearDismissNeeds } from "../view-state.js"

const needsA: NonNullable<ViewState["needs"]> = {
  title: "One thing needs you.",
  body: "Cancel the duplicate",
  actions: ["review", "not-now"],
}

describe("shouldClearDismissNeeds", () => {
  it("clears when next needs is null", () => {
    expect(shouldClearDismissNeeds(needsA, null)).toBe(true)
  })

  it("clears when previous needs was null", () => {
    expect(shouldClearDismissNeeds(null, needsA)).toBe(true)
  })

  it("keeps dismiss when needs identity is unchanged", () => {
    expect(shouldClearDismissNeeds(needsA, { ...needsA, actions: [...needsA.actions] })).toBe(false)
  })

  it("clears when title changes", () => {
    expect(shouldClearDismissNeeds(needsA, { ...needsA, title: "Different" })).toBe(true)
  })

  it("clears when body changes", () => {
    expect(shouldClearDismissNeeds(needsA, { ...needsA, body: "Different" })).toBe(true)
  })

  it("clears when actions change", () => {
    expect(shouldClearDismissNeeds(needsA, { ...needsA, actions: ["approve"] })).toBe(true)
  })
})