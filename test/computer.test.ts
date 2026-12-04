import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { AgentFrozen, StagehandComputer, type StagehandComputerOptions } from "../src/computer.js"
import { BROWSER_PAGE_NOT_OPEN } from "../src/config.js"

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

type FakePage = {
  dead: boolean
  typed: string[]
  focused: boolean
  async url(): Promise<string>
  async title(): Promise<string>
  async setViewportSize(): Promise<void>
  async screenshot(): Promise<Uint8Array>
  evaluate(expression: unknown, arg?: unknown): Promise<unknown>
  async type(text: string): Promise<void>
  async keyPress(): Promise<void>
  async click(): Promise<void>
  async scroll(): Promise<void>
}

function fakePage(): FakePage {
  return {
    dead: false,
    typed: [],
    focused: false,
    async url() {
      if (this.dead) throw new Error("closed")
      return "https://example.com/"
    },
    async title() {
      return "Example"
    },
    async setViewportSize() {
      return undefined
    },
    async screenshot() {
      return new Uint8Array([0xff, 0xd8])
    },
    async evaluate(_expression, _arg) {
      return this.focused
    },
    async type(text) {
      this.typed.push(text)
    },
    async keyPress() {
      return undefined
    },
    async click() {
      return undefined
    },
    async scroll() {
      return undefined
    },
  }
}

function localComputer(dir: string, page: FakePage, acts: string[]) {
  let launches = 0
  let releases = 0
  let connected = false
  const api = {
    async createContext() {
      return { id: "ctx" }
    },
    async createSession() {
      return { id: "unused", connectUrl: "" }
    },
    async retrieve() {
      return { id: "s", status: "RUNNING", connectUrl: "" }
    },
    async liveView() {
      return "https://live.example/view"
    },
    async release() {
      releases += 1
    },
  }
  const browser = {
    sessionId: "s1",
    get connected() {
      return connected
    },
    closed: false,
    context: {
      async activePage() {
        return page
      },
      async pages() {
        return [page]
      },
      async newPage() {
        return page
      },
      async cookies() {
        return []
      },
    },
    async close() {
      connected = false
    },
    async disconnect() {
      connected = false
    },
  }
  const computer = new StagehandComputer({
    dataDir: dir,
    apiKey: "test-key",
    projectId: "p",
    api,
    launch: async () => {
      launches += 1
      connected = true
      page.dead = false
      return browser
    },
    createStagehand: async () => ({
      async act(instruction: string) {
        acts.push(instruction)
        return { data: { success: true, message: "" } }
      },
      async extract() {
        return { data: { extraction: "" } }
      },
      async observe() {
        return { data: [] }
      },
      async close() {
        return undefined
      },
    }),
  } satisfies StagehandComputerOptions)
  return {
    computer,
    launches: () => launches,
    releases: () => releases,
  }
}

describe("StagehandComputer", () => {
  it("opens a new session when the stored page is already closed", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-stagehand-"))
    dirs.push(dir)
    const page = fakePage()
    const harness = localComputer(dir, page, [])
    await harness.computer.wake()
    expect(harness.launches()).toBe(1)
    await harness.computer.wake()
    expect(harness.launches()).toBe(1)
    page.dead = true
    await harness.computer.wake()
    expect(harness.launches()).toBe(2)
    expect(harness.releases()).toBe(1)
    await harness.computer.wake()
    expect(harness.launches()).toBe(2)
    await harness.computer.close()
  })

  it("freezes agent actions while the user drives", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-stagehand-"))
    dirs.push(dir)
    const computer = new StagehandComputer({ dataDir: dir, apiKey: "test-key" })
    computer.setDriver("user")
    await expect(computer.act("Go to example.com")).rejects.toBeInstanceOf(AgentFrozen)
    await expect(computer.userType("a")).rejects.toThrow(BROWSER_PAGE_NOT_OPEN)
  })

  it("types a vault value without putting it in the act instruction", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-stagehand-"))
    dirs.push(dir)
    const page = fakePage()
    const acts: string[] = []
    const harness = localComputer(dir, page, acts)
    await harness.computer.wake()
    page.focused = false
    await harness.computer.fillSecret("site password", "s3cret-value")
    expect(acts).toHaveLength(1)
    expect(acts[0]).not.toContain("s3cret-value")
    expect(page.typed).toEqual(["s3cret-value"])
    page.focused = true
    await harness.computer.fillSecret("site password", "other-secret")
    expect(acts).toHaveLength(1)
    expect(page.typed).toEqual(["s3cret-value", "other-secret"])
    await harness.computer.close()
  })
})
