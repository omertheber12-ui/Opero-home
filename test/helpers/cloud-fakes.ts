import { FakeComputer, type PageAction } from "../../src/computer/computer.js"
import { BROWSER_PAGE_NOT_OPEN } from "../../src/config.js"
import type { BrowserHandle, SessionPort, StagehandClient, StagehandDeps, StagehandPage } from "../../src/computer/stagehand-computer.js"

/**
 * A FakeComputer shaped like the cloud browser: each function call starts detached, user
 * input fails until `wake()`, `detach()` drops the connection, and `close()` releases only
 * a session it is connected to (an unwoken close does nothing).
 */
export class CloudFakeComputer extends FakeComputer {
  private connected(): void {
    if (!this.awake) throw new Error(BROWSER_PAGE_NOT_OPEN)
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

type Launch = NonNullable<StagehandDeps["browsers"]>["launch"]

/**
 * A fake Stagehand 4 client. `create` records the browser handle. observe returns one action,
 * act replays it, and extract says the page is done.
 */
export function fakeStagehand() {
  const created: BrowserHandle[] = []
  const calls: string[] = []
  let closes = 0
  let browserCloses = 0
  let initFails = false
  let connectFails = 0
  let seenVariables: Record<string, { value: string; description: string }> = {}
  let actTimeout = 0
  let onAct: (() => void) | null = null
  const page: StagehandPage = {
    async screenshot() { return new Uint8Array(Buffer.from("jpeg")) },
    async setViewportSize() { calls.push("viewport") },
    async click(x, y) { calls.push(`click:${x},${y}`) },
    async type(text) { calls.push(`type:${text}`) },
    async keyPress(key) { calls.push(`key:${key}`) },
    async scroll() { calls.push("scroll") },
  }
  const handle = (sessionId: string): BrowserHandle => {
    latest = {
      sessionId,
      connected: true,
      context: { activePage: async () => page },
      async disconnect() { closes += 1 },
      async close() { browserCloses += 1 },
    }
    return latest
  }
  const client = (): StagehandClient => ({
    async observe(_instruction, options) {
      seenVariables = (options?.variables ?? {}) as typeof seenVariables
      const action: PageAction = { selector: "h1", description: "Read the heading", method: "click" }
      return { data: [action] }
    },
    async act(action, options) {
      actTimeout = options?.timeout ?? 0
      seenVariables = (options?.variables ?? {}) as typeof seenVariables
      onAct?.()
      const description = typeof action === "string" ? action : action.description
      return { data: { success: true, message: "ok", actionDescription: description } }
    },
    async extract() {
      return { data: { status: "done" as const, message: "heading visible" } }
    },
    async close() { closes += 1 },
  })
  let latest: BrowserHandle | null = null
  let launches = 0
  const connects: string[] = []
  const browsers: NonNullable<StagehandDeps["browsers"]> = {
    launch: (async () => {
      launches += 1
      return handle("s-launched")
    }) as Launch,
    async connect(options) {
      connects.push(options.sessionId)
      if (connectFails > 0) {
        connectFails -= 1
        throw new Error("connect failed")
      }
      return handle(options.sessionId)
    },
  }
  const create = async (browser: BrowserHandle): Promise<StagehandClient> => {
    created.push(browser)
    if (initFails) throw new Error("attach failed")
    return client()
  }
  return {
    create,
    browsers,
    created,
    calls,
    closes: () => closes,
    browserCloses: () => browserCloses,
    launches: () => launches,
    connects: () => connects,
    variables: () => seenVariables,
    actTimeout: () => actTimeout,
    failInit: () => { initFails = true },
    failConnect: () => { connectFails += 1 },
    /** What Stagehand reports after the Browserbase connection closes. */
    endSession: () => { if (latest) latest.connected = false },
    onAct: (hook: () => void) => { onAct = hook },
  }
}

/** A SessionPort that starts with no session. `store` remembers the one Stagehand launches. */
export function fakeSessionPort() {
  let opens = 0
  let releases = 0
  let storedReleases = 0
  let stored: string | null = null
  const port: SessionPort = {
    async open() {
      opens += 1
      const sessionId = stored
      return {
        sessionId,
        contextId: "ctx",
        liveView: sessionId ? "https://live" : "",
        release: async () => { releases += 1; stored = null },
      }
    },
    async store(sessionId) {
      stored = sessionId
      return { liveView: "https://live", release: async () => { releases += 1; stored = null } }
    },
    async releaseStored() {
      storedReleases += 1
      stored = null
    },
  }
  return {
    port,
    opens: () => opens,
    releases: () => releases,
    storedReleases: () => storedReleases,
    stored: () => stored,
  }
}
