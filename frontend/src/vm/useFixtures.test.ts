import { describe, expect, it } from "vitest"
import { fixturesEnabled } from "./useFixtures.ts"

describe("useFixtures", () => {
  it("defaults to fixtures without a live store", () => {
    expect(fixturesEnabled(false)).toBe(true)
  })

  it("respects fixture=0 in the query string", () => {
    const prev = window.location.search
    window.history.replaceState({}, "", "?fixture=0")
    expect(fixturesEnabled(true)).toBe(false)
    window.history.replaceState({}, "", prev || "/")
  })
})