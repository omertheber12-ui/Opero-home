import { describe, expect, it } from "vitest"
import { portFromSession, type SessionLike } from "../house/browser.js"

describe("portFromSession", () => {
  it("hides the picture when a password field is on the page", async () => {
    const session: SessionLike = {
      async goto() {},
      url: () => "https://example.com/login",
      async text() { return "Sign in" },
      async act() {},
      async extract() { return "Sign in" },
      async passwordVisible() { return true },
      async shot() { return Buffer.from("jpeg") },
    }
    const port = portFromSession(session)
    expect(await port.passwordVisible()).toBe(true)
    expect(await port.shot()).toBeNull()
  })
})
