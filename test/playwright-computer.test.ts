import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { AgentFrozen, type Computer, type ComputerStep } from "../src/computer/computer.js"
import {
  openPlaywrightMcp,
  type CdpBrowser,
  type CdpContext,
  type CdpPage,
  type McpHandle,
  type PlaywrightMcpDeps,
} from "../src/computer/playwright-mcp-computer.js"
import {
  AGENT_RUN_MS,
  MISSING_CDP_URL,
  MISSING_GROK_KEY_SHORT,
  OBSERVE_ACT_LIMIT,
  OPERO_ACTOR_MODEL,
  ROUND_NO_PAGE,
  ROUND_UNFINISHED,
} from "../src/config.js"
import type { ChatMessage, ModelTurn } from "../src/model/chat-client.js"

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "opero-playwright-"))
  dirs.push(dir)
  return dir
}

function browser(): { browser: CdpBrowser; calls: string[]; flags: boolean[] } {
  const calls: string[] = []
  const flags: boolean[] = []
  const page: CdpPage = {
    async screenshot() {
      calls.push("screenshot")
      return new Uint8Array([1, 2, 3])
    },
    async setViewportSize() {
      calls.push("viewport")
    },
    mouse: {
      async click(x, y) {
        calls.push(`click:${x},${y}`)
      },
      async wheel() {
        calls.push("wheel")
      },
    },
    keyboard: {
      async type(text) {
        calls.push(`type:${text}`)
      },
      async press(key) {
        calls.push(`key:${key}`)
      },
    },
  }
  const context: CdpContext = {
    pages: () => [page],
    async newPage() {
      return page
    },
  }
  const handle: CdpBrowser = {
    contexts: () => [context],
    async newContext() {
      return context
    },
    isConnected: () => true,
    async close() {
      flags.push(handle._shouldCloseConnectionOnClose === true)
      calls.push("browser-close")
    },
  }
  return { browser: handle, calls, flags }
}

function harness(turns: ModelTurn[], options: { toolText?: string; onTool?: (name: string, args: Record<string, unknown>) => void } = {}) {
  const toolCalls: Array<{ name: string; args: Record<string, unknown> }> = []
  const seen: ChatMessage[][] = []
  const toolNames: string[][] = []
  const steps: ComputerStep[] = []
  let sessions = 0
  let releases = 0
  let mcpCloses = 0
  const pages = browser()
  let cdp = 0
  const deps: PlaywrightMcpDeps = {
    xaiKey: "test-key",
    async connect() {
      sessions += 1
      return { connectUrl: "wss://cdp.example/session", liveView: "https://live", release: async () => { releases += 1 } }
    },
    async connectOverCDP() {
      cdp += 1
      return pages.browser
    },
    async openMcp(): Promise<McpHandle> {
      return {
        async listTools() {
          return [
            { name: "browser_snapshot", description: "Look at the page", inputSchema: { type: "object", properties: {} } },
            { name: "browser_type", description: "Type text", inputSchema: { type: "object", properties: { text: { type: "string" } } } },
          ]
        },
        async callTool(name, args) {
          toolCalls.push({ name, args })
          options.onTool?.(name, args)
          return { text: options.toolText ?? "page", isError: false }
        },
        async close() {
          mcpCloses += 1
        },
      }
    },
    async completeTurn(input) {
      seen.push(structuredClone(input.messages))
      toolNames.push(input.tools.map((tool) => tool.name))
      expect(input.model).toBe(OPERO_ACTOR_MODEL)
      const next = turns[seen.length - 1] ?? turns[turns.length - 1]
      if (!next) return { content: "", toolCalls: [] }
      return next
    },
  }
  return {
    deps,
    toolCalls,
    seen,
    toolNames,
    steps,
    pages,
    counts: () => ({ sessions, releases, mcpCloses, cdp }),
  }
}

describe("Playwright MCP computer", () => {
  it("keeps the session on detach and reconnects on the next wake", async () => {
    const rig = harness([])
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    await computer.wake()
    expect(rig.counts()).toMatchObject({ sessions: 1, cdp: 1, releases: 0 })
    expect(rig.pages.calls).toContain("viewport")
    expect(computer.liveView()).toBe("https://live")
    await computer.pointer(4, 5)
    await computer.userType("hi")
    await computer.userPress("Enter")
    await computer.userScroll("down")
    expect(rig.pages.calls).toEqual(expect.arrayContaining(["click:4,5", "type:hi", "key:Enter", "wheel"]))
    const shot = await computer.screenshot()
    expect(shot.equals(Buffer.from([1, 2, 3]))).toBe(true)
    await computer.detach()
    expect(rig.counts()).toMatchObject({ releases: 0, mcpCloses: 1 })
    expect(rig.pages.flags).toEqual([false])
    await computer.wake()
    expect(rig.counts()).toMatchObject({ sessions: 1, cdp: 2, releases: 0 })
    await computer.close()
    expect(rig.counts().releases).toBe(1)
    expect(computer.liveView()).toBe("")
  })

  it("releases a stored session on close when this process never woke", async () => {
    let stored = 0
    let connects = 0
    const computer = await openPlaywrightMcp(await tempDir(), {
      releaseStored: async () => { stored += 1 },
      async connect() {
        connects += 1
        return { connectUrl: "wss://cdp.example/session", liveView: "https://live", release: async () => {} }
      },
    })
    await computer.close()
    expect(stored).toBe(1)
    expect(connects).toBe(0)
    await computer.detach()
    expect(stored).toBe(1)
  })

  it("does not release the stored session after the opened session is released", async () => {
    let stored = 0
    let releases = 0
    const pages = browser()
    const computer = await openPlaywrightMcp(await tempDir(), {
      releaseStored: async () => { stored += 1 },
      async connect() {
        return { connectUrl: "wss://cdp.example/session", liveView: "https://live", release: async () => { releases += 1 } }
      },
      async connectOverCDP() {
        return pages.browser
      },
      async openMcp() {
        return {
          async listTools() { return [] },
          async callTool() { return { text: "", isError: false } },
          async close() {},
        }
      },
    })
    await computer.wake()
    await computer.close()
    expect(releases).toBe(1)
    expect(stored).toBe(0)
  })

  it("releases a session that has no cdp url", async () => {
    let releases = 0
    const computer = await openPlaywrightMcp(await tempDir(), {
      async connect() {
        return { connectUrl: "", liveView: "", release: async () => { releases += 1 } }
      },
    })
    await expect(computer.wake()).rejects.toThrow(MISSING_CDP_URL)
    expect(releases).toBe(1)
  })

  it("calls a browser tool, then report, and does not send report to the browser", async () => {
    const rig = harness([
      { content: "", toolCalls: [{ id: "1", name: "browser_snapshot", arguments: "{}" }] },
      { content: "", toolCalls: [{ id: "2", name: "report", arguments: JSON.stringify({ status: "done", message: "Example Domain" }) }] },
    ])
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    const read = await computer.run("Read the heading", {}, (step) => rig.steps.push(step))
    expect(read).toEqual({ status: "done", message: "Example Domain" })
    expect(rig.toolCalls.map((call) => call.name)).toEqual(["browser_snapshot"])
    expect(rig.toolNames[0]).toContain("report")
    expect(rig.toolNames[0]).toContain("browser_snapshot")
    expect(rig.steps).toEqual([{ tool: "browser_snapshot", text: "Using browser_snapshot…", success: true }])
  })

  it("substitutes a secret only in the type call and redacts it everywhere else", async () => {
    const secret = "pa55word-unique"
    const rig = harness(
      [
        {
          content: "",
          toolCalls: [{
            id: "1",
            name: "browser_type",
            arguments: JSON.stringify({ element: "Password", ref: "e1", text: "%detail_1_1%" }),
          }],
        },
        {
          content: "",
          toolCalls: [{ id: "2", name: "report", arguments: JSON.stringify({ status: "done", message: `Signed in with ${secret}` }) }],
        },
      ],
      { toolText: `filled ${secret}` },
    )
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    const read = await computer.run(
      "Sign in. Type %detail_1_1%.",
      { detail_1_1: { value: secret, description: "Site Password" } },
      (step) => rig.steps.push(step),
    )
    expect(rig.toolCalls[0]?.args).toMatchObject({ element: "Password", text: secret })
    expect(JSON.stringify(rig.seen)).not.toContain(secret)
    expect(JSON.stringify(rig.seen[1])).toContain("[secret]")
    expect(JSON.stringify(rig.steps)).not.toContain(secret)
    expect(read).toEqual({ status: "done", message: "Signed in with [secret]" })
  })

  it("finishes the tool already running, then stops when the person has the screen", async () => {
    let computer: Computer | null = null
    let tools = 0
    const rig = harness(
      [
        { content: "", toolCalls: [{ id: "1", name: "browser_snapshot", arguments: "{}" }] },
        { content: "", toolCalls: [{ id: "2", name: "report", arguments: JSON.stringify({ status: "done", message: "too late" }) }] },
      ],
      {
        onTool: () => {
          tools += 1
          computer?.setDriver("user")
        },
      },
    )
    computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    await expect(computer.run("Read", {}, () => undefined)).rejects.toBeInstanceOf(AgentFrozen)
    expect(tools).toBe(1)
    expect(rig.seen).toHaveLength(1)
  })

  it("refuses a run that starts while the person has the screen", async () => {
    let turns = 0
    const rig = harness([])
    const original = rig.deps.completeTurn!
    rig.deps.completeTurn = async (input) => {
      turns += 1
      return original(input)
    }
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    computer.setDriver("user")
    await expect(computer.run("Read", {}, () => undefined)).rejects.toBeInstanceOf(AgentFrozen)
    expect(turns).toBe(0)
  })

  it("returns continue after the browser-tool budget with no report", async () => {
    const rig = harness([
      { content: "", toolCalls: [{ id: "1", name: "browser_snapshot", arguments: "{}" }] },
    ])
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    const read = await computer.run("Keep going", {}, () => undefined)
    expect(read).toEqual({ status: "continue", ended: "budget", message: `${ROUND_UNFINISHED} page` })
    expect(rig.toolCalls).toHaveLength(OBSERVE_ACT_LIMIT)
    expect(rig.seen).toHaveLength(OBSERVE_ACT_LIMIT + 1)
    expect(rig.toolNames.at(-1)).toEqual(["report"])
  })

  it("returns continue when the clock is already at the run deadline and does not call the model", async () => {
    let turns = 0
    const rig = harness([])
    let clock = 0
    rig.deps.now = () => {
      const reading = clock
      clock = AGENT_RUN_MS
      return reading
    }
    rig.deps.completeTurn = async () => {
      turns += 1
      return { content: "", toolCalls: [] }
    }
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    const read = await computer.run("Read the heading", {}, () => undefined)
    expect(read).toEqual({ status: "continue", message: ROUND_NO_PAGE, ended: "timeout" })
    expect(turns).toBe(0)
    expect(rig.toolCalls).toHaveLength(0)
  })

  it("reports a country wall before the browser budget is spent", async () => {
    const rig = harness([
      { content: "", toolCalls: [{ id: "1", name: "browser_snapshot", arguments: "{}" }] },
      {
        content: "",
        toolCalls: [{
          id: "2",
          name: "report",
          arguments: JSON.stringify({ status: "blocked", blocker: "country", message: "open in selected countries only" }),
        }],
      },
    ])
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    const read = await computer.run("Check delivery", {}, () => undefined)
    expect(read).toEqual({ status: "blocked", blocker: "country", message: "open in selected countries only" })
    expect(rig.toolCalls.length).toBeLessThan(OBSERVE_ACT_LIMIT)
  })

  it("a report-only turn after the budget can name the wall", async () => {
    const snap = { content: "", toolCalls: [{ id: "s", name: "browser_snapshot", arguments: "{}" }] }
    const rig = harness([
      ...Array.from({ length: OBSERVE_ACT_LIMIT }, () => snap),
      {
        content: "",
        toolCalls: [{
          id: "r",
          name: "report",
          arguments: JSON.stringify({ status: "blocked", blocker: "country", message: "open in selected countries only" }),
        }],
      },
    ])
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    const read = await computer.run("Check delivery", {}, () => undefined)
    expect(read).toEqual({
      status: "blocked",
      blocker: "country",
      ended: "budget",
      message: "open in selected countries only",
    })
    expect(rig.toolCalls).toHaveLength(OBSERVE_ACT_LIMIT)
    expect(rig.toolNames.at(-1)).toEqual(["report"])
  })

  it("redacts a secret in the excerpt when the report-only turn says nothing", async () => {
    const secret = "pa55word-unique"
    const snap = { content: "", toolCalls: [{ id: "s", name: "browser_snapshot", arguments: "{}" }] }
    const rig = harness(
      [...Array.from({ length: OBSERVE_ACT_LIMIT }, () => snap), { content: "", toolCalls: [] }],
      { toolText: `wall ${secret}` },
    )
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    const read = await computer.run("Check delivery", { detail_1_1: { value: secret, description: "Site Password" } }, () => undefined)
    expect(read.status).toBe("continue")
    expect(read.ended).toBe("budget")
    expect(read.message.length).toBeGreaterThan(0)
    expect(read.message).not.toContain(secret)
    expect(read.message).toContain("[secret]")
  })

  it("fails the round when the xAI key is missing", async () => {
    let turns = 0
    const rig = harness([])
    rig.deps.xaiKey = ""
    rig.deps.completeTurn = async () => {
      turns += 1
      return { content: "", toolCalls: [] }
    }
    const computer = await openPlaywrightMcp(await tempDir(), rig.deps)
    await computer.wake()
    await expect(computer.run("Read", {}, () => undefined)).rejects.toThrow(MISSING_GROK_KEY_SHORT)
    expect(turns).toBe(0)
  })
})
