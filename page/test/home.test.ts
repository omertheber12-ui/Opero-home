import { describe, expect, it } from "vitest"
import { home } from "../home.js"
import { idle, working } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("home", () => {
  it("shows greeting offline pill and clear line without needs", () => {
    const html = home(idle)
    expect(html).toContain(idle.greeting)
    expect(html).toContain(COPY.offline)
    expect(html).toContain('class="live-pill lg is-offline"')
    expect(html).toContain('class="opero-mark"')
    expect(html).toContain('<span class="pero">PERO</span>')
    expect(html).not.toContain('id="needs-card"')
  })

  it("omits now card when house has no active mission", () => {
    const html = home({ ...working, now: null })
    expect(html).not.toContain('id="now-card"')
    expect(html).not.toContain('id="now-watch"')
  })

  it("keeps home line from state when there is no needs card", () => {
    const html = home({ ...idle, homeLine: "Still your headline." })
    expect(html).toContain("Still your headline.")
    expect(html).not.toContain('id="needs-card"')
  })

  it("starts activity today collapsed", () => {
    const html = home(working)
    expect(html).toMatch(/id="today-toggle"[^>]*aria-expanded="false"/)
    expect(html).toContain('<ul id="today-list" hidden>')
  })

  it("shows needs card review not now and now watch", () => {
    const html = home(working)
    expect(html).toContain("One thing needs you.")
    expect(html).toContain("Cancel the duplicate health policy")
    expect(html).toContain(COPY.review)
    expect(html).toContain(COPY.notNow)
    expect(html).toContain('id="needs-review"')
    expect(html).toContain('id="needs-not-now"')
    expect(html).toContain('class="needs-card needs-glow lg"')
    expect(html).toContain('id="now-card"')
    expect(html).toContain('class="now-progress"')
    expect(html).toContain('id="now-watch"')
    expect(html).toContain(COPY.activityToday)
    expect(html).toContain(COPY.nextUp)
    expect(html).toContain('id="next-up"')
    expect(html).toContain('icon-list-check')
    expect(html).toContain('id="today-toggle"')
    expect(html).toContain("activity-chevron")
  })
})