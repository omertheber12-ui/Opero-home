import { describe, expect, it } from "vitest"
import { ACCESS_PROTOCOL, accessAllowed, checkAccessCodeFormat, codeFromProtocols, startupProblem } from "../src/chat/access.js"

describe("checkAccessCodeFormat", () => {
  it("accepts 6 to 64 token characters", () => {
    expect(checkAccessCodeFormat("abc123")).toBe(true)
    expect(checkAccessCodeFormat("a-b_C9")).toBe(true)
    expect(checkAccessCodeFormat("x".repeat(64))).toBe(true)
  })
  it("rejects short, long, and odd characters", () => {
    expect(checkAccessCodeFormat("abcde")).toBe(false)
    expect(checkAccessCodeFormat("x".repeat(65))).toBe(false)
    expect(checkAccessCodeFormat("abc 123")).toBe(false)
    expect(checkAccessCodeFormat("abc,123")).toBe(false)
    expect(checkAccessCodeFormat("abc.123")).toBe(false)
    expect(checkAccessCodeFormat("")).toBe(false)
  })
})

describe("codeFromProtocols", () => {
  it("reads the token after the access protocol", () => {
    expect(codeFromProtocols(`${ACCESS_PROTOCOL}, secret1`)).toBe("secret1")
    expect(codeFromProtocols(`  ${ACCESS_PROTOCOL} ,   secret1  `)).toBe("secret1")
    expect(codeFromProtocols(`other, ${ACCESS_PROTOCOL}, secret1`)).toBe("secret1")
  })
  it("returns null when missing", () => {
    expect(codeFromProtocols(undefined)).toBeNull()
    expect(codeFromProtocols("")).toBeNull()
    expect(codeFromProtocols(ACCESS_PROTOCOL)).toBeNull()
    expect(codeFromProtocols(`${ACCESS_PROTOCOL},`)).toBeNull()
    expect(codeFromProtocols("secret1")).toBeNull()
  })
})

describe("accessAllowed", () => {
  it("allows everything when no code is configured", () => {
    expect(accessAllowed(undefined, undefined)).toBe(true)
    expect(accessAllowed("whatever", "")).toBe(true)
  })
  it("requires the right code", () => {
    expect(accessAllowed(`${ACCESS_PROTOCOL}, secret1`, "secret1")).toBe(true)
    expect(accessAllowed(`${ACCESS_PROTOCOL}, secret2`, "secret1")).toBe(false)
    expect(accessAllowed(`${ACCESS_PROTOCOL}, secret1x`, "secret1")).toBe(false)
    expect(accessAllowed(undefined, "secret1")).toBe(false)
    expect(accessAllowed("secret1", "secret1")).toBe(false)
  })
})

describe("startupProblem", () => {
  it("is fine on loopback with no code", () => {
    for (const host of ["127.0.0.1", "localhost", "::1"]) expect(startupProblem(host, undefined)).toBeNull()
  })
  it("refuses a public host without a code", () => {
    expect(startupProblem("0.0.0.0", undefined)).toMatch(/OPERO_ACCESS_CODE/)
  })
  it("accepts a public host with a good code", () => {
    expect(startupProblem("0.0.0.0", "a".repeat(24))).toBeNull()
  })
  it("wants at least 24 characters on a public host", () => {
    expect(startupProblem("0.0.0.0", "secret1")).toMatch(/24/)
    expect(startupProblem("0.0.0.0", "a".repeat(23))).toMatch(/24/)
    expect(startupProblem("127.0.0.1", "secret1")).toBeNull()
  })
  it("treats other spellings as public", () => {
    for (const host of ["::", "", "::ffff:127.0.0.1"]) {
      expect(startupProblem(host, undefined)).toMatch(/OPERO_ACCESS_CODE/)
    }
  })
  it("refuses a malformed code anywhere", () => {
    expect(startupProblem("127.0.0.1", "short")).toMatch(/6/)
    expect(startupProblem("0.0.0.0", "bad code!")).not.toBeNull()
  })
  it("never repeats the code", () => {
    expect(startupProblem("0.0.0.0", "bad code!")).not.toContain("bad code!")
  })
})
