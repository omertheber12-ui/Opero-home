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

  it("hides home needs card after not now but keeps orb pending on chat", () => {
    const homeHtml = render(working, "home", { dismissNeedsOnHome: true })
    expect(homeHtml).not.toContain('id="needs-card"')
    expect(homeHtml).toContain('id="opero-dot"')
    const chatHtml = render(working, "chat", { dismissNeedsOnHome: true })
    expect(chatHtml).toContain('id="opero-dot"')
    expect(chatHtml).toContain('id="needs-card"')
  })

  it("turns orb dot off only while needs card shows on home", () => {
    expect(render(working, "home")).not.toContain('id="opero-dot"')
    expect(render(working, "home", { dismissNeedsOnHome: true })).toContain('id="opero-dot"')
    expect(render(working, "chat")).toContain('id="opero-dot"')
    for (const route of ["vault", "account"] as const) {
      expect(render(working, route, { dismissNeedsOnHome: true })).toContain('id="opero-dot"')
    }
  })

  it("home shows a needs card only when the house has one", () => {
    const html = render(
      {
        ...idle,
        homeLine: "One thing needs you.",
        needs: {
          title: "Cancel the duplicate health policy",
          body: "You're covered twice for private health.",
          actions: ["review", "not-now"],
        },
      },
      "home",
    )
    expect(html).toContain("One thing needs you.")
    expect(html).toContain("Review with Opero")
    expect(html).toContain("Not now")
  })
})