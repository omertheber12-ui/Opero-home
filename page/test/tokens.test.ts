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

  it("defines phone shell width safe-area and bottom clearance", () => {
    const tokens = readFileSync(resolve("page/tokens.css"), "utf8")
    const style = readFileSync(resolve("page/style.css"), "utf8")
    expect(tokens).toContain("--content-max: 430px")
    expect(tokens).toContain("--shell-bottom: 150px")
    expect(tokens).toContain("--safe-inline-start: env(safe-area-inset-left, 0px)")
    expect(style).toContain("max-width: var(--content-max)")
    expect(style).toContain("calc(var(--safe-bottom) + var(--shell-bottom))")
    expect(style).toMatch(/\.dock-fade[\s\S]*pointer-events:\s*none/)
    expect(style).toMatch(/\.dock-fade[\s\S]*var\(--bg\)/)
    expect(style).not.toContain("max-width: 480px")
  })
})