import { describe, expect, it } from "vitest"
import type { ViewState } from "../../shared/types.js"
import { shouldClearDismissNeeds } from "../view-state.js"
import { render } from "../render.js"
import { mapClick } from "../actions.js"
import { working } from "../fixtures.js"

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

describe("dismiss needs on home", () => {
  it("not now hides the home card and turns the orb dot on", () => {
    expect(mapClick("needs-not-now", working, "home")).toEqual({
      frame: { type: "answer", action: "not-now" },
      dismissNeedsOnHome: true,
    })
    const html = render(working, "home", { dismissNeedsOnHome: true })
    expect(html).not.toContain('id="needs-card"')
    expect(html).toContain('id="opero-dot"')
    expect(html).toContain(working.homeLine)
  })

  it("shows the home needs card again when dismiss clears on new needs", () => {
    expect(shouldClearDismissNeeds(needsA, null)).toBe(true)
    const html = render(working, "home", { dismissNeedsOnHome: false })
    expect(html).toContain('id="needs-card"')
    expect(html).not.toContain('id="opero-dot"')
  })
})