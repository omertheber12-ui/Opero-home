import { describe, expect, it } from "vitest"
import { render } from "../render.js"
import { idle, working, signing } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("render", () => {
  it("draws empty chat and not-built vault account", () => {
    expect(render(idle, "chat")).toContain(COPY.ask)
    expect(render(idle, "chat")).toContain(COPY.promptInsurance)
    expect(render(idle, "vault")).toContain(COPY.notBuilt)
    expect(render(idle, "account")).toContain(COPY.notBuilt)
    expect(render(idle, "vault")).toContain('id="dock-vault"')
  })

  it("home shows needs and watch; computer shows signing and take over", () => {
    expect(render(working, "home")).toContain(COPY.review)
    expect(render(working, "home")).toContain(COPY.notNow)
    expect(render(working, "chat")).toContain(COPY.watchMyScreen)
    expect(render(working, "chat")).toContain("Check my car insurance renewal")
    const computerHtml = render(signing, "computer")
    expect(computerHtml).toContain(COPY.signingIn)
    expect(computerHtml).toContain(COPY.takeOver)
    expect(computerHtml).not.toContain('id="dock-home"')
  })
})