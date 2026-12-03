import { describe, expect, it } from "vitest"
import { parseRoute, type Route } from "../route.js"

describe("parseRoute", () => {
  it("maps hash to home chat computer vault account", () => {
    expect(parseRoute("#home")).toBe("home")
    expect(parseRoute("#chat")).toBe("chat")
    expect(parseRoute("#computer")).toBe("computer")
    expect(parseRoute("#vault")).toBe("vault")
    expect(parseRoute("#account")).toBe("account")
    expect(parseRoute("")).toBe("home")
  })
})