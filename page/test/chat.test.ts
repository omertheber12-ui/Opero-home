import { describe, expect, it } from "vitest"
import { chat } from "../chat.js"
import { idle, working } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("chat", () => {
  it("empty chat shows ask prompts and mission composer", () => {
    const html = chat(idle)
    expect(html).toContain(COPY.ask)
    expect(html).toContain(COPY.promptInsurance)
    expect(html).toContain(COPY.promptReview)
    expect(html).toContain(COPY.promptToday)
    expect(html).toContain('id="prompt-insurance"')
    expect(html).toContain('class="agent-avatar opero-face"')
    expect(html).toContain('icon-shield')
    expect(html).toContain('icon-check')
    expect(html).toContain('icon-clock')
    expect(html).toContain(COPY.composerMission)
  })

  it("running chat shows thread mission watch approval and status strip", () => {
    const withApprove: typeof working = {
      ...working,
      needs: {
        title: "Cancel the duplicate health policy",
        body: "Saves about ₪1,700 a year",
        actions: ["approve", "not-now"],
      },
    }
    const html = chat(withApprove)
    expect(html).toContain("On it. I'll compare your renewal")
    expect(html).toContain(COPY.working)
    expect(html).toContain(COPY.watchMyScreen)
    expect(html).toContain('id="now-watch"')
    expect(html).toContain('id="needs-approve"')
    expect(html).toContain('id="needs-not-now"')
    expect(html).toContain('id="status-strip"')
    expect(html).toContain(COPY.composerReply)
  })

  it("shows activity crumbs under the agent row when present", () => {
    const html = chat({
      ...working,
      activity: ["browser: open portal", "browser: read calendar"],
    })
    expect(html).toContain('id="agent-activity"')
    expect(html).toContain("browser: open portal")
    expect(html).toContain("browser: read calendar")
  })
})