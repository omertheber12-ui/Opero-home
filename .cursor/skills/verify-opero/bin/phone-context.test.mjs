import { describe, expect, it } from "vitest"
import { OPERO_PHONE_CONTEXT, OPERO_PHONE_LABEL } from "./phone-context.mjs"

describe("OPERO_PHONE_CONTEXT", () => {
  it("is an iPhone-14-sized touch phone, not a desktop pane", () => {
    expect(OPERO_PHONE_LABEL).toBe("iPhone 14 (390×844)")
    expect(OPERO_PHONE_CONTEXT.viewport).toEqual({ width: 390, height: 844 })
    expect(OPERO_PHONE_CONTEXT.deviceScaleFactor).toBe(3)
    expect(OPERO_PHONE_CONTEXT.isMobile).toBe(true)
    expect(OPERO_PHONE_CONTEXT.hasTouch).toBe(true)
    expect(OPERO_PHONE_CONTEXT.userAgent).toMatch(/iPhone/)
    expect(OPERO_PHONE_CONTEXT.userAgent).toMatch(/Mobile/)
  })
})