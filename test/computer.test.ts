import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { AgentFrozen, FakeComputer } from "../src/computer/computer.js"
import { openStagehand } from "../src/computer/stagehand-computer.js"
import { AGENT_TOOL_TIMEOUT_MS } from "../src/config.js"
import { fakeSessionPort, fakeStagehand } from "./helpers/cloud-fakes.js"

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "opero-computer-"))
  dirs.push(dir)
  return dir
}

function fakeContexts() {
  const calls: string[] = []
  return {
    calls,
    api: {
      async createContext() { calls.push("createContext"); return { id: "ctx" } },
    },
  }
}

const variables = { detail_1_1: { value: "pa55", description: "Site Password" } }

describe("fake computer", () => {
  it("refuses agent work while the user has the screen and keeps the profile", async () => {
    const dir = await tempDir()
    const computer = new FakeComputer(dir)
    computer.setDriver("user")
    await expect(computer.observe("Read the heading", {})).rejects.toBeInstanceOf(AgentFrozen)
    computer.setDriver("agent")
    await computer.close()
    expect((await stat(dir)).isDirectory()).toBe(true)
  })
})

describe("Stagehand computer", () => {
  it("launches one Browserbase browser through Stagehand and closes it", async () => {
    const f = fakeContexts()
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      projectId: "p",
      contexts: f.api,
      browsers: sh.browsers,
      create: sh.create,
    })
    await computer.wake()
    await computer.wake()
    expect(f.calls).toEqual(["createContext"])
    expect(sh.launches()).toBe(1)
    expect(sh.created).toHaveLength(1)
    expect(sh.created[0]?.sessionId).toBe("s-launched")
    expect(sh.calls).toContain("viewport")
    await computer.close()
    expect(sh.browserCloses()).toBe(1)
  })

  it("closes the browser when Stagehand cannot attach", async () => {
    const sh = fakeStagehand()
    sh.failInit()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      contexts: fakeContexts().api,
      browsers: sh.browsers,
      create: sh.create,
    })
    await expect(computer.wake()).rejects.toThrow("attach failed")
    expect(sh.browserCloses()).toBe(1)
  })

  it("replays an observed action and reads the page", async () => {
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      contexts: fakeContexts().api,
      browsers: sh.browsers,
      create: sh.create,
    })
    await computer.wake()
    const actions = await computer.observe("Read the heading", variables)
    const acted = await computer.act(actions[0]!, variables)
    const read = await computer.extract("Decide the task")
    expect(actions[0]).toMatchObject({ selector: "h1", description: "Read the heading" })
    expect(acted).toEqual({ success: true, message: "ok", description: "Read the heading" })
    expect(read).toEqual({ status: "done", message: "heading visible" })
    expect(sh.variables()).toEqual(variables)
    expect(sh.actTimeout()).toBe(AGENT_TOOL_TIMEOUT_MS)
  })

  it("refuses the next call after the person takes the screen", async () => {
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      contexts: fakeContexts().api,
      browsers: sh.browsers,
      create: sh.create,
    })
    await computer.wake()
    sh.onAct(() => computer.setDriver("user"))
    const actions = await computer.observe("Read the heading", {})
    await computer.act(actions[0]!, {})
    await expect(computer.extract("Decide")).rejects.toBeInstanceOf(AgentFrozen)
    computer.setDriver("agent")
    await computer.pointer(10, 20)
    expect(sh.calls).toContain("click:10,20")
  })

  it("opens a fresh browser when the Browserbase connection has ended", async () => {
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      contexts: fakeContexts().api,
      browsers: sh.browsers,
      create: sh.create,
    })
    await computer.wake()
    sh.endSession()
    await computer.wake()
    expect(sh.launches()).toBe(2)
    expect(sh.browserCloses()).toBe(1)
    const read = await computer.extract("Decide")
    expect(read.status).toBe("done")
  })
})

describe("Stagehand computer on a session port", () => {
  it("keeps the session on detach and reconnects on the next wake", async () => {
    const p = fakeSessionPort()
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      session: p.port,
      browsers: sh.browsers,
      create: sh.create,
    })
    await computer.wake()
    expect(sh.launches()).toBe(1)
    expect(computer.liveView()).toBe("https://live")
    await computer.detach()
    expect(p.releases()).toBe(0)
    await computer.wake()
    expect(p.opens()).toBe(2)
    expect(sh.connects()).toEqual(["s-launched"])
    expect(sh.closes()).toBe(1)
    await computer.close()
    expect(p.releases()).toBe(1)
  })

  it("launches a new browser when reconnecting fails", async () => {
    const p = fakeSessionPort()
    const sh = fakeStagehand()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      session: p.port,
      browsers: sh.browsers,
      create: sh.create,
    })
    await computer.wake()
    await computer.detach()
    sh.failConnect()
    await computer.wake()
    expect(sh.launches()).toBe(2)
    expect(p.stored()).toBe("s-launched")
    const read = await computer.extract("Decide")
    expect(read.status).toBe("done")
  })

  it("ends the stored session on a close that never woke", async () => {
    const p = fakeSessionPort()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      session: p.port,
      browsers: fakeStagehand().browsers,
      create: fakeStagehand().create,
    })
    await computer.close()
    expect(p.storedReleases()).toBe(1)
    expect(p.opens()).toBe(0)
  })

  it("releases the session when Stagehand cannot attach", async () => {
    const p = fakeSessionPort()
    const sh = fakeStagehand()
    sh.failInit()
    const computer = await openStagehand(await tempDir(), {
      apiKey: "k",
      session: p.port,
      browsers: sh.browsers,
      create: sh.create,
    })
    await expect(computer.wake()).rejects.toThrow("attach failed")
    expect(p.releases()).toBe(1)
    expect(sh.browserCloses()).toBe(1)
  })
})
