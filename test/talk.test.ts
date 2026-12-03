import { describe, expect, it } from "vitest"
import { ON_IT_FALLBACK } from "../house/config.js"
import { replyText } from "../house/talk.js"

describe("replyText", () => {
  it("uses the model text", () => {
    expect(replyText({ text: "On it. I'll compare the quotes." })).toBe("On it. I'll compare the quotes.")
  })

  it("falls back when the model text is empty", () => {
    expect(replyText({})).toBe(ON_IT_FALLBACK)
    expect(replyText({ text: "  " })).toBe(ON_IT_FALLBACK)
  })
})
