import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { AgentFrozen, FakeComputer, type AgentStep } from "../src/computer/computer.js"
import { openStagehand } from "../src/computer/stagehand-computer.js"
import { AGENT_TOOL_TIMEOUT_MS } from "../src/config.js"
import { executeUntilAborted, fakeSessionPort, fakeStagehand } from "./helpers/cloud-fakes.js"

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "opero-computer-"))
  dirs.push(dir)
  return dir
}

function fakeApi() {
  const calls: string[] = []
  let sessions = 0
  return {
    calls,
    api: {
      async createContext() { calls.push("createContext"); return { id: "ctx" } },
      async createSession() { sessions += 1; calls.push(`createSession:s${sessions}`); return { id: `s${sessions}`, connectUrl: "" } },
      async liveView() { return "https://live.example/view" },
      async release(id: string) { calls.push(`release:${id}`) },
    },
  }
}

const run = (onStep: (step: AgentStep) => void = () => undefined) => ({
  instruction: "Read the heading",
  maxSteps: 5,
  variables: { detail_1_1: { value: "pa55", description: "Site Password" } },
  onStep,
})

describe("fake computer", () => {
  it("refuses agent work while the user has the screen and keeps the profile", async () => {
    const dir = await tempDir()
    const computer = new FakeComputer(dir)
    computer.setDriver("user")
    await expect(computer.runAgent(run())).rejects.toBeInstanceOf(AgentFrozen)
    await expect(computer.goto("https://example.com")).rejects.toBeInstanceOf(AgentFrozen)
    computer.setDriver("agent")
    await computer.close()
    expect((await stat(dir)).isDirectory()).toBe(true)
  })
})

describe("Stagehand computer", () => {
  it("opens one Browserbase session, attaches Stagehand to it by id, and releases it on close", async () => {
    const f = fakeApi()
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), { apiKey: "k", projectId: "p", api: f.api, model: "grok-4.7", create: sh.create })
    await computer.wake()
    await computer.wake()
    expect(f.calls).toEqual(["createContext", "createSession:s1"])
    expect(sh.created).toHaveLength(1)
    expect(sh.created[0]).toMatchObject({
      env: "BROWSERBASE",
      browserbaseSessionID: "s1",
      keepAlive: true,
      disableAPI: true,
      experimental: true,
      model: { modelName: "xai/grok-4.7" },
    })
    expect(sh.calls).toContain("viewport")
    expect(computer.liveView()).toBe("https://live.example/view")
    await computer.close()
    expect(f.calls).toContain("release:s1")
    expect(sh.closes()).toBe(1)
  })

  it("releases the new session when Stagehand cannot attach", async () => {
    const f = fakeApi()
    const sh = fakeStagehand()
    sh.failInit()
    const computer = await openStagehand(await tempDir(), { apiKey: "k", api: f.api, create: sh.create })
    await expect(computer.wake()).rejects.toThrow("attach failed")
    expect(f.calls).toContain("release:s1")
  })

  it("reports each agent tool call as a step and returns the agent's outcome", async () => {
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), { apiKey: "k", api: fakeApi().api, create: sh.create })
    await computer.wake()
    const steps: AgentStep[] = []
    const outcome = await computer.runAgent(run((step) => steps.push(step)))
    expect(steps).toEqual([{ tool: "act", reasoning: "clicking" }])
    expect(outcome).toEqual({
      completed: true,
      success: true,
      message: "heading visible",
      steps: 1,
      url: "https://example.com/",
      timedOut: false,
    })
  })

  it("passes the variables untouched and bounds each tool call", async () => {
    const sh = fakeStagehand()
    let seen: Record<string, { value: string; description: string }> = {}
    let toolTimeout = 0
    sh.setExecute(async (options) => {
      seen = options.variables
      toolTimeout = options.toolTimeout
      return { success: true, completed: true, message: "", actions: [] }
    })
    const computer = await openStagehand(await tempDir(), { apiKey: "k", api: fakeApi().api, create: sh.create })
    await computer.wake()
    await computer.runAgent(run())
    expect(seen).toEqual({ detail_1_1: { value: "pa55", description: "Site Password" } })
    expect(toolTimeout).toBe(AGENT_TOOL_TIMEOUT_MS)
  })

  it("throws AgentFrozen when the person takes the screen and Stagehand rejects the abort", async () => {
    const sh = fakeStagehand()
    sh.setExecute(executeUntilAborted)
    const computer = await openStagehand(await tempDir(), { apiKey: "k", api: fakeApi().api, create: sh.create })
    await computer.wake()
    const running = computer.runAgent(run())
    computer.setDriver("user")
    await expect(running).rejects.toBeInstanceOf(AgentFrozen)
  })

  it("returns a timed-out outcome when the run hits its wall clock", async () => {
    const sh = fakeStagehand()
    sh.setExecute(executeUntilAborted)
    const computer = await openStagehand(await tempDir(), { apiKey: "k", api: fakeApi().api, create: sh.create, runMs: 20 })
    await computer.wake()
    const outcome = await computer.runAgent(run())
    expect(outcome).toEqual({
      completed: false,
      success: false,
      message: "",
      steps: 1,
      url: "https://example.com/",
      timedOut: true,
    })
  })

  it("stops a running agent when the person takes the screen", async () => {
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), { apiKey: "k", api: fakeApi().api, create: sh.create })
    sh.setExecute(async (options) => {
      computer.setDriver("user")
      expect(options.signal.aborted).toBe(true)
      return { success: false, completed: false, message: "aborted", actions: [] }
    })
    await computer.wake()
    await expect(computer.runAgent(run())).rejects.toBeInstanceOf(AgentFrozen)
    await expect(computer.runAgent(run())).rejects.toBeInstanceOf(AgentFrozen)
    computer.setDriver("agent")
    await computer.pointer(10, 20)
    expect(sh.calls).toContain("click:10,20")
  })

  it("reads the page title and text", async () => {
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), { apiKey: "k", api: fakeApi().api, create: sh.create })
    expect(await computer.page()).toEqual({ url: "about:blank", title: "", text: "" })
    await computer.wake()
    expect(await computer.page()).toEqual({ url: "https://example.com/", title: "Example", text: "heading visible" })
  })
})

describe("Stagehand computer on a session port", () => {
  it("keeps the session on detach and reattaches on the next wake", async () => {
    const p = fakeSessionPort()
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), { apiKey: "k", session: p.port, create: sh.create })
    await computer.wake()
    await computer.detach()
    expect(p.releases()).toBe(0)
    await computer.wake()
    expect(p.opens()).toBe(2)
    expect(sh.closes()).toBe(1)
    await computer.close()
    expect(p.releases()).toBe(1)
  })

  it("ends the stored session on a close that never woke", async () => {
    const p = fakeSessionPort()
    const computer = await openStagehand(await tempDir(), { apiKey: "k", session: p.port, create: fakeStagehand().create })
    await computer.close()
    expect(p.storedReleases()).toBe(1)
    expect(p.opens()).toBe(0)
  })

  it("releases the session when Stagehand cannot attach", async () => {
    const p = fakeSessionPort()
    const sh = fakeStagehand()
    sh.failInit()
    const computer = await openStagehand(await tempDir(), { apiKey: "k", session: p.port, create: sh.create })
    await expect(computer.wake()).rejects.toThrow("attach failed")
    expect(p.releases()).toBe(1)
  })
})
