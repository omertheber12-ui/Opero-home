import { describe, expect, it } from "vitest"
import { portFromSession, type SessionLike } from "../house/browser.js"

describe("portFromSession", () => {
  it("exposes liveUrl and password visibility without screenshots", async () => {
    const session: SessionLike = {
      async goto() {},
      url: () => "https://example.com/login",
      async text() { return "Sign in" },
      async act() {},
      async extract() { return "Sign in" },
      async passwordVisible() { return true },
      liveUrl: () => "https://example.test/live",
      async ensure() {},
    }
    const port = portFromSession(session)
    expect(await port.passwordVisible()).toBe(true)
    expect(port.liveUrl()).toBe("https://example.test/live")
    await port.ensure()
  })
})
