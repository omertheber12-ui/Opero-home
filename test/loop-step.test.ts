import { afterEach, describe, expect, it } from "vitest"
import { HouseLoop, type LoopEvent } from "../src/agent/loop.js"
import { BUDGET_STOP_QUESTION } from "../src/config.js"
import { fakeDeps } from "./helpers/loop-fakes.js"

const cleanups: Array<() => void> = []

function cloudDeps(options: Parameters<typeof fakeDeps>[0] = {}) {
  const deps = fakeDeps(options)
  cleanups.push(deps.cleanup)
  return deps
}

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})

describe("HouseLoop.step", () => {
  it("with a schedule dep, acceptMission plans and queues a round instead of looping", async () => {
    const scheduled: number[] = []
    const deps = cloudDeps({ schedule: (delayMs = 0) => scheduled.push(delayMs) })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("check example.com title")
    expect(loop.mission?.status).toBe("running")
    expect(scheduled).toEqual([0])
    expect(deps.computer.lastSnapshotId).toBe("")
    expect(deps.computer.calls.filter((call) => call === "goto")).toHaveLength(0)
  })

  it("step() runs exactly one round and says whether to go again", async () => {
    const scheduled: number[] = []
    const deps = cloudDeps({
      schedule: (delayMs = 0) => scheduled.push(delayMs),
      executorActions: [
        { type: "goto", url: "https://example.com" },
        { type: "done", evidence: "Example Domain" },
      ],
    })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    expect(await loop.step()).toBe("again")
    expect(deps.computer.calls.filter((call) => call === "goto")).toHaveLength(1)
    expect(await loop.step()).toBe("stop")
    expect(loop.mission?.status).toBe("done")
    expect(scheduled).toEqual([0])
  })

  it("a rescue whose own retry fails asks the person instead of rescuing again", async () => {
    const events: LoopEvent[] = []
    const retry = { type: "replace" as const, action: { type: "goto" as const, url: "https://example.com" } }
    const deps = cloudDeps({
      schedule: () => undefined,
      events,
      executorActions: [{ type: "goto", url: "https://example.com" }],
      reviews: Array.from({ length: 50 }, () => retry),
    })
    deps.computer.goto = async () => {
      throw new Error("net::ERR_NAME_NOT_RESOLVED")
    }
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    expect(await loop.step()).toBe("stop")
    expect(events.filter((e) => e.type === "thinking" && e.text.startsWith("Reviewing")).length).toBeLessThanOrEqual(2)
    expect(events.some((e) => e.type === "question")).toBe(true)
  })

  it("step() connects the browser before it reads the page", async () => {
    const deps = cloudDeps({ schedule: () => undefined, executorActions: [{ type: "goto", url: "https://example.com" }] })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    deps.computer.calls.length = 0
    await loop.step()
    expect(deps.computer.calls[0]).toBe("wake")
  })

  it("step() is a no-op stop when the user is driving", async () => {
    const events: LoopEvent[] = []
    const deps = cloudDeps({ schedule: () => undefined, events })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    loop.setDriver("user")
    events.length = 0
    expect(await loop.step()).toBe("stop")
    expect(deps.computer.lastSnapshotId).toBe("")
    expect(events.filter((event) => event.type === "thinking")).toEqual([])
  })

  it("without a schedule dep, behaviour is unchanged (pursue loops to the end)", async () => {
    const deps = cloudDeps({ executorActions: [{ type: "done", evidence: "Example Domain" }] })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    expect(loop.mission?.status).toBe("done")
  })

  it("asks the budget question once the budget is spent, then stops silently", async () => {
    const events: LoopEvent[] = []
    const deps = cloudDeps({ schedule: () => undefined, events })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    loop.mission = { ...loop.mission!, modelCalls: loop.mission!.budget }
    events.length = 0

    expect(await loop.step()).toBe("stop")
    expect(events).toContainEqual({ type: "question", question: BUDGET_STOP_QUESTION, reason: "verify" })
    expect(loop.mission?.status).toBe("waiting_on_user")

    events.length = 0
    expect(await loop.step()).toBe("stop")
    expect(events).toEqual([])
  })

  it("starts and schedules the next queued mission when a mission stops", async () => {
    const scheduled: number[] = []
    const deps = cloudDeps({ schedule: (delayMs = 0) => scheduled.push(delayMs) })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    loop.queue.push("open example.org")
    expect(await loop.step()).toBe("again")
    expect(await loop.step()).toBe("stop")
    expect(loop.mission?.request).toBe("open example.org")
    expect(loop.mission?.status).toBe("running")
    expect(loop.queue).toEqual([])
    expect(scheduled).toEqual([0, 0])
  })

  it("leaves a chat line between steps to the next step without scheduling again", async () => {
    const scheduled: number[] = []
    const events: LoopEvent[] = []
    const deps = cloudDeps({ schedule: (delayMs = 0) => scheduled.push(delayMs), events })
    let converses = 0
    const converse = deps.planner.converse.bind(deps.planner)
    deps.planner.converse = async (input) => {
      converses += 1
      return converse(input)
    }
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    expect(await loop.step()).toBe("again")

    await loop.acceptMission("how is it going?")
    expect(converses).toBe(0)
    expect(scheduled).toEqual([0])

    await loop.step()
    expect(converses).toBe(1)
    expect(events).toContainEqual({ type: "message", role: "agent", text: "stub" })
    expect(scheduled).toEqual([0])
  })

  it("blocks the mission and stops when a round throws", async () => {
    const events: LoopEvent[] = []
    const deps = cloudDeps({ schedule: () => undefined, events })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    deps.computer.snapshot = async () => {
      throw new Error("browser went away")
    }
    expect(await loop.step()).toBe("stop")
    expect(loop.mission?.status).toBe("blocked")
    expect(events).toContainEqual({ type: "message", role: "agent", text: "browser went away" })
  })

  it("answers a line queued before a budget stop, after the budget question", async () => {
    const scheduled: number[] = []
    const events: LoopEvent[] = []
    const deps = cloudDeps({ schedule: (delayMs = 0) => scheduled.push(delayMs), events })
    let converses = 0
    const converse = deps.planner.converse.bind(deps.planner)
    deps.planner.converse = async (input) => {
      converses += 1
      return converse(input)
    }
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    loop.mission = { ...loop.mission!, modelCalls: loop.mission!.budget }
    await loop.acceptMission("how is it going?")
    expect(converses).toBe(0)

    expect(await loop.step()).toBe("stop")
    expect(converses).toBe(1)
    const question = events.findIndex((event) => event.type === "question" && event.question === BUDGET_STOP_QUESTION)
    const reply = events.findIndex((event) => event.type === "message" && event.role === "agent" && event.text === "stub")
    expect(question).toBeGreaterThanOrEqual(0)
    expect(reply).toBeGreaterThan(question)
    expect(scheduled).toEqual([0])
  })

  it("answers a line that arrives during a round that ends with stop", async () => {
    const events: LoopEvent[] = []
    const deps = cloudDeps({ schedule: () => undefined, events, pageTextAfterGoto: "a page without the end" })
    let converses = 0
    const converse = deps.planner.converse.bind(deps.planner)
    deps.planner.converse = async (input) => {
      converses += 1
      return converse(input)
    }
    const loop = new HouseLoop(deps)
    deps.executor.next = async () => {
      await loop.acceptMission("are you stuck?")
      return { type: "ask", question: "Which account should I use?", reason: "fact" }
    }
    await loop.acceptMission("open example.com")
    expect(await loop.step()).toBe("again")
    expect(converses).toBe(0)

    expect(await loop.step()).toBe("stop")
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(converses).toBe(1)
    expect(events).toContainEqual({ type: "message", role: "agent", text: "stub" })
  })

  it("with credential cards off, a missing detail asks in chat instead of showing a card", async () => {
    const events: LoopEvent[] = []
    const deps = cloudDeps({
      schedule: () => undefined,
      events,
      pageTextAfterGoto: "Sign in. Password",
      executorActions: [{ type: "fill_detail", description: "Site Password" }],
    })
    const loop = new HouseLoop({ ...deps, credentialCards: false })
    await loop.acceptMission("sign in to example.com")
    while ((await loop.step()) === "again") {
      // one round at a time
    }
    expect(events.some((event) => event.type === "credential_request")).toBe(false)
    expect(loop.pendingCredential).toBeNull()
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.questionReason).toBe("secret")
    expect(events.some((event) => event.type === "question" && event.reason === "secret")).toBe(true)
  })
})

