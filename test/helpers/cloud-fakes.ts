import { AgentAbortError, type V3Options } from "@browserbasehq/stagehand"
import { FakeComputer, type PageView } from "../../src/computer/computer.js"
import { BLANK_URL } from "../../src/config.js"
import type { SessionPort, StagehandLike, StagehandPage } from "../../src/computer/stagehand-computer.js"

/**
 * A FakeComputer shaped like the cloud browser: each function call starts detached, user
 * input fails until `wake()`, `detach()` drops the connection, and `close()` releases only
 * a session it is connected to (an unwoken close does nothing).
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

  /** An unwoken call has no page, so it reads blank. */
  override async page(): Promise<PageView> {
    if (!this.awake) return { url: BLANK_URL, title: "", text: "" }
    return super.page()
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

type Execute = ReturnType<StagehandLike["agent"]>["execute"]

/**
 * A fake Stagehand. Records each created instance's options and closes. `execute` defaults to
 * one `act` tool call and a successful finish; replace it to script the agent.
 */
export function fakeStagehand() {
  const created: V3Options[] = []
  const calls: string[] = []
  let closes = 0
  let initFails = false
  let execute: Execute = async (options) => {
    options.callbacks.onStepFinish({ text: "clicking", toolCalls: [{ toolName: "act" }] })
    return { success: true, completed: true, message: "heading visible", actions: [] }
  }
  const page: StagehandPage = {
    async goto(url) { calls.push(`goto:${url}`) },
    url: () => "https://example.com/",
    async title() { return "Example" },
    async screenshot() { return Buffer.from("jpeg") },
    async evaluate() { return "heading visible" as never },
    async setViewportSize() { calls.push("viewport") },
    async click(x, y) { calls.push(`click:${x},${y}`) },
    async type(text) { calls.push(`type:${text}`) },
    async keyPress(key) { calls.push(`key:${key}`) },
    async scroll() { calls.push("scroll") },
  }
  const create = (options: V3Options): StagehandLike => {
    created.push(options)
    return {
      async init() {
        if (initFails) throw new Error("attach failed")
      },
      async close() { closes += 1 },
      context: { activePage: () => page, pages: () => [page] },
      agent: () => ({ execute: (options) => execute(options) }),
    }
  }
  return {
    create,
    created,
    calls,
    closes: () => closes,
    failInit: () => { initFails = true },
    setExecute: (next: Execute) => { execute = next },
  }
}

/** An agent run that waits for its signal, then rejects the way Stagehand 3.7 does. */
export const executeUntilAborted: Execute = (options) =>
  new Promise((_resolve, reject) => {
    options.callbacks.onStepFinish({ text: "", toolCalls: [{ toolName: "act" }] })
    options.signal.addEventListener("abort", () => reject(new AgentAbortError("aborted")), { once: true })
  })

/** A SessionPort that hands out session ids. Counts opens, releases and stored releases. */
export function fakeSessionPort() {
  let opens = 0
  let releases = 0
  let storedReleases = 0
  const port: SessionPort = {
    async open() {
      opens += 1
      return { sessionId: `s${opens}`, liveView: "https://live", release: async () => { releases += 1 } }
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
  }
}
