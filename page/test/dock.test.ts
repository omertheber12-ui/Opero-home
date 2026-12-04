import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { dock } from "../dock.js"
import { notBuilt } from "../not-built.js"
import { COPY } from "../copy.js"

describe("dock and not-built", () => {
  it("renders five dock slots and pending orb id", () => {
    const html = dock({ active: "home", pending: true })
    expect(html).toContain('id="dock-home"')
    expect(html).toContain('id="dock-computer"')
    expect(html).toContain('id="dock-opero"')
    expect(html).toContain('id="dock-vault"')
    expect(html).toContain('id="dock-account"')
    expect(html).toContain('id="opero-dot"')
    expect(html).toContain('class="dock-orb-mark"')
    expect(html).toContain('class="opero-mark"')
  })

  it("marks active home slot and chat orb", () => {
    const homeDock = dock({ active: "home", pending: false })
    expect(homeDock).toMatch(/id="dock-home"[^>]*class="dock-slot is-active"/)
    expect(dock({ active: "chat", pending: false })).toContain('class="dock-orb is-active"')
  })

  it("vault and account say not built", () => {
    expect(notBuilt()).toContain(COPY.notBuilt)
    expect(notBuilt()).toContain('id="not-found"')
  })

  it("fades the dock with theme background tokens", () => {
    const style = readFileSync(resolve("page/style.css"), "utf8")
    expect(style).toMatch(/\.dock-fade[\s\S]*color-mix\(in srgb, var\(--bg\)/)
    expect(style).not.toMatch(/rgb\(245\s+247\s+250/)
  })

  it("shows the same Opero mark as the header and pulses the orb glow", () => {
    const html = dock({ active: "home", pending: false })
    expect(html).toContain('fill="var(--navy)"')
    expect(html).toContain('fill="var(--mint)"')
    const style = readFileSync(resolve("page/style.css"), "utf8")
    const glass = readFileSync(resolve("page/glass.css"), "utf8")
    expect(style).toMatch(/\.dock-orb[\s\S]*animation:\s*orb-glow/)
    expect(style).not.toMatch(/\.dock-orb-mark \.opero-mark rect:first-child/)
    expect(glass).toMatch(/@keyframes orb-glow/)
  })
})