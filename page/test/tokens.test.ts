import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

describe("tokens", () => {
  it("defines navy mint bg and glass classes", () => {
    const tokens = readFileSync(resolve("page/tokens.css"), "utf8")
    const glass = readFileSync(resolve("page/glass.css"), "utf8")
    expect(tokens).toContain("--navy: #293754")
    expect(tokens).toContain("--mint: #09C8B8")
    expect(tokens).toContain("--bg: #F5F7FA")
    expect(glass).toContain(".lg")
    expect(glass).toContain(".lgd")
  })
})