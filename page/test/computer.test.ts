import { describe, expect, it } from "vitest"
import { computer } from "../computer.js"
import { working, signing } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("computer", () => {
  it("shows live stream take over and plan controls while agent drives", () => {
    const html = computer(working)
    expect(html).toContain('role="dialog"')
    expect(html).toContain(`src="${working.screen.liveUrl}"`)
    expect(html).toContain("computer-stream")
    expect(html).not.toContain("data:image/jpeg;base64,")
    expect(html).toContain('id="take-over"')
    expect(html).toContain(COPY.takeOver)
    expect(html).toContain('id="plan-open"')
    expect(html).toContain('id="computer-close"')
    expect(html).not.toContain('id="dock-home"')
  })

  it("shows give back when user drives", () => {
    const html = computer({ ...working, driver: "user" })
    expect(html).toContain('id="give-back"')
    expect(html).toContain(COPY.giveBack)
    expect(html).not.toContain('id="take-over"')
  })

  it("hides live stream and shows signing cover when screen.hidden", () => {
    const html = computer(signing)
    expect(html).toContain(COPY.signingIn)
    expect(html).toContain(COPY.signingWhy)
    expect(html).toContain('id="signing-cover"')
    expect(html).not.toContain("<iframe")
    expect(html).not.toContain("data:image/jpeg;base64,")
    expect(html).toContain('id="take-over"')
    expect(html).toContain("disabled")
  })

  it("plan sheet shows goal steer chips and change plan composer", () => {
    const html = computer(working, { planOpen: true })
    expect(html).toContain(COPY.goal)
    expect(html).toContain(working.plan!.end)
    expect(html).toContain('id="skip-c"')
    expect(html).toContain('id="also-home"')
    expect(html).toContain(COPY.composerPlan)
  })
})