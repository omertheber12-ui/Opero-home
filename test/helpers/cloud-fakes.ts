import type { Browser, BrowserContext, Page } from "playwright-core"
import { FakeComputer, type PageSnapshot } from "../../src/computer/computer.js"
import { BLANK_URL } from "../../src/config.js"
import type { SessionPort } from "../../src/computer/playwright-computer.js"

/**
 * A FakeComputer shaped like the cloud browser: each function call starts detached, user
 * input fails until `wake()`, `detach()` drops the connection, and `close()` releases only
 * a session it is connected to (an unwoken close does nothing, like openChrome without a port).
 */
export class CloudFakeComputer extends FakeComputer {
  private connected(): void {
    if (!this.awake) throw new Error("Browser page is not open")
  }

  override async detach(): Promise<void> {
    await super.detach()
    this.awake = false
  }

  override async close(): Promise<void> {
    if (!this.awake) {
      this.calls.push("close:unwoken")
      return
    }
    await super.close()
  }

  /** Like openChrome: an unwoken call has no page, so the snapshot reads blank. */
  override async snapshot(): Promise<PageSnapshot> {
    if (!this.awake) return { id: "unwoken", url: BLANK_URL, text: "", title: "", headings: [], controls: [] }
    return super.snapshot()
  }

  override async goto(url: string): Promise<void> {
    this.connected()
    await super.goto(url)
  }

  override async pointer(x: number, y: number): Promise<void> {
    this.connected()
    await super.pointer(x, y)
  }

  override async userScroll(direction: "up" | "down"): Promise<void> {
    this.connected()
    await super.userScroll(direction)
  }

  override async userType(text: string): Promise<void> {
    this.connected()
    await super.userType(text)
  }

  override async userPress(key: string): Promise<void> {
    this.connected()
    await super.userPress(key)
  }
}

/** A SessionPort over fake playwright objects. Counts opens, releases, stored releases and closes. */
export function fakeSessionPort() {
  let opens = 0
  let releases = 0
  let storedReleases = 0
  let closes = 0
  const port: SessionPort = {
    async open() {
      opens += 1
      const page = {
        isClosed: () => false,
        async setViewportSize() { return undefined },
        url: () => "https://example.com/",
      } as unknown as Page
      const context = { pages: () => [page], async newPage() { return page } } as unknown as BrowserContext
      let connected = true
      const browser = {
        isConnected: () => connected,
        async close() { connected = false; closes += 1 },
        contexts: () => [context],
        async newContext() { return context },
      } as unknown as Browser
      return { browser, liveView: "https://live", release: async () => { releases += 1 } }
    },
    async releaseStored() {
      storedReleases += 1
    },
  }
  return {
    port,
    opens: () => opens,
    releases: () => releases,
    storedReleases: () => storedReleases,
    closes: () => closes,
  }
}
