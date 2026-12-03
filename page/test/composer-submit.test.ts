import { describe, expect, it } from "vitest"
import { mapComposerSubmit } from "../actions.js"

describe("mapComposerSubmit", () => {
  it("sends mission from chat and steer from computer plan", () => {
    expect(mapComposerSubmit("Check my insurance", "chat")).toEqual({
      frame: { type: "mission", text: "Check my insurance" },
    })
    expect(mapComposerSubmit("Skip Insurer C", "computer")).toEqual({
      frame: { type: "steer", text: "Skip Insurer C" },
    })
    expect(mapComposerSubmit("   ", "chat")).toEqual({})
  })

  it("never builds a ClientFrame with empty text", () => {
    expect(mapComposerSubmit("", "chat").frame).toBeUndefined()
    expect(mapComposerSubmit("\t", "computer").frame).toBeUndefined()
  })
})