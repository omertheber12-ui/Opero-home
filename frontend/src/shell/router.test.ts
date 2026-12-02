import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ensureCanonicalHash, parseHash } from "./router"

describe("parseHash", () => {
  it.each([
    ["#home", "home"],
    ["#chat", "chat"],
    ["#vault", "vault"],
    ["#account", "account"],
    ["#intro", "intro"],
  ] as const)("maps %s to %s", (hash, route) => {
    expect(parseHash(hash)).toBe(route)
  })

  it("maps legacy house and insurance to chat", () => {
    expect(parseHash("#house")).toBe("chat")
    expect(parseHash("#insurance")).toBe("chat")
  })

  it("maps missing and unknown hashes to home", () => {
    expect(parseHash("")).toBe("home")
    expect(parseHash("#")).toBe("home")
    expect(parseHash("#unknown")).toBe("home")
  })
})

describe("ensureCanonicalHash", () => {
  beforeEach(() => {
    vi.stubGlobal("location", {
      hash: "",
      replace: vi.fn(),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("replaces legacy hashes with #chat", () => {
    const replace = vi.fn()
    vi.stubGlobal("location", { hash: "#house", replace })

    expect(ensureCanonicalHash()).toBe("chat")
    expect(replace).toHaveBeenCalledWith("#chat")
  })

  it("replaces empty hashes with #home", () => {
    const replace = vi.fn()
    vi.stubGlobal("location", { hash: "", replace })

    expect(ensureCanonicalHash()).toBe("home")
    expect(replace).toHaveBeenCalledWith("#home")
  })

  it("leaves #intro canonical", () => {
    const replace = vi.fn()
    vi.stubGlobal("location", { hash: "#intro", replace })

    expect(ensureCanonicalHash()).toBe("intro")
    expect(replace).not.toHaveBeenCalled()
  })
})