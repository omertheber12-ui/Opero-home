import { describe, expect, it } from "vitest"
import { PORT, ON_IT_FALLBACK } from "../house/config.js"

describe("config", () => {
  it("serves the house on 8787 and keeps a fallback reply", () => {
    expect(PORT).toBe(8787)
    expect(ON_IT_FALLBACK).toBe("I'm on it.")
  })
})
