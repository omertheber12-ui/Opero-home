import { describe, expect, it } from "vitest"
import { composer } from "../composer.js"
import { COPY } from "../copy.js"

describe("composer", () => {
  it("draws attach input and mic with mission placeholder", () => {
    const html = composer({ placeholder: COPY.composerMission, tone: "light" })
    expect(html).toContain('id="composer"')
    expect(html).toContain('id="composer-attach"')
    expect(html).toContain('id="composer-mic"')
    expect(html).toContain(`placeholder="${COPY.composerMission}"`)
    expect(html).toContain('data-dead="true"')
  })
})