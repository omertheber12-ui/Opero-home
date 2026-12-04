import { describe, expect, it } from "vitest"
import { liveStreamFrame, screenIsLive } from "../screen-live.js"
import { home } from "../home.js"
import { computer } from "../computer.js"
import { idle, working, signing } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("screen live stream", () => {
  it("treats liveUrl without hidden as live", () => {
    expect(screenIsLive({ hidden: false, image: null, liveUrl: "https://example.test/live" })).toBe(true)
    expect(screenIsLive({ hidden: true, image: null, liveUrl: "https://example.test/live" })).toBe(false)
    expect(screenIsLive({ hidden: false, image: null, liveUrl: null })).toBe(false)
  })

  it("builds an iframe for the live-view URL", () => {
    const html = liveStreamFrame('https://example.test/a?b="c"', "live-stream")
    expect(html).toContain("<iframe")
    expect(html).toContain("https://example.test/a?b=&quot;c&quot;")
    expect(html).toContain('class="live-stream"')
  })

  it("shows Offline pills on home when there is no live stream", () => {
    const html = home(idle)
    expect(html).toContain(COPY.offline)
    expect(html).toContain("live-pill lg is-offline")
    expect(html).not.toMatch(/live-pill lg"><i class="dot pulse"><\/i>LIVE/)
  })

  it("embeds the live stream in now thumb and computer when live", () => {
    const homeHtml = home(working)
    expect(homeHtml).toContain(COPY.live)
    expect(homeHtml).toContain(`src="${working.screen.liveUrl}"`)
    expect(homeHtml).toContain("thumb-stream")
    expect(homeHtml).toContain('id="now-watch"')

    const computerHtml = computer(working)
    expect(computerHtml).toContain(`src="${working.screen.liveUrl}"`)
    expect(computerHtml).toContain("computer-stream")
    expect(computerHtml).not.toContain("data:image/jpeg;base64,")
  })

  it("hides the stream while signing in", () => {
    expect(computer(signing)).toContain('id="signing-cover"')
    expect(computer(signing)).not.toContain("<iframe")
    expect(home({ ...signing, now: working.now })).toContain("live-badge is-offline")
  })
})
