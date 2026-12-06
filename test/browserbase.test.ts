import { describe, expect, it } from "vitest"
import { sessionBody } from "../src/computer/browserbase.js"

describe("session body", () => {
  it("adds an Israel proxy country and does not set a region", () => {
    const body = sessionBody("ctx", undefined, "IL")
    expect(body.proxies).toEqual([{ type: "browserbase", geolocation: { country: "IL" } }])
    expect(body).not.toHaveProperty("region")
  })

  it("omits proxies when no country is set", () => {
    const body = sessionBody("ctx")
    expect(body.proxies).toBeUndefined()
    expect(body).not.toHaveProperty("region")
  })
})
