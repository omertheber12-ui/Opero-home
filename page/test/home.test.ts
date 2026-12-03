import { describe, expect, it } from "vitest"
import { home } from "../home.js"
import { idle, working } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("home", () => {
  it("shows greeting live pill and clear line without needs", () => {
    const html = home(idle)
    expect(html).toContain(idle.greeting)
    expect(html).toContain(COPY.live)
    expect(html).not.toContain('id="needs-card"')
  })

  it("shows needs card review not now and now watch", () => {
    const html = home(working)
    expect(html).toContain("One thing needs you.")
    expect(html).toContain("Cancel the duplicate health policy")
    expect(html).toContain(COPY.review)
    expect(html).toContain(COPY.notNow)
    expect(html).toContain('id="needs-review"')
    expect(html).toContain('id="needs-not-now"')
    expect(html).toContain('id="now-card"')
    expect(html).toContain('id="now-watch"')
    expect(html).toContain(COPY.activityToday)
    expect(html).toContain(COPY.nextUp)
  })
})