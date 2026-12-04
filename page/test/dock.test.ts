import { describe, expect, it } from "vitest"
import { dock } from "../dock.js"
import { notBuilt } from "../not-built.js"
import { COPY } from "../copy.js"

describe("dock and not-built", () => {
  it("renders five dock slots and pending orb id", () => {
    const html = dock({ active: "home", pending: true })
    expect(html).toContain('id="dock-home"')
    expect(html).toContain('id="dock-computer"')
    expect(html).toContain('id="dock-opero"')
    expect(html).toContain("opero-face")
    expect(html).toContain('id="dock-vault"')
    expect(html).toContain('id="dock-account"')
    expect(html).toContain('id="opero-dot"')
  })

  it("vault and account say not built", () => {
    expect(notBuilt()).toContain(COPY.notBuilt)
    expect(notBuilt()).toContain('id="not-found"')
  })
})