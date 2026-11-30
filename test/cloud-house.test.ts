import { describe, expect, it } from "vitest"
import { memoryStore, type CloudStore } from "../src/cloud/store.js"
import { memoryScheduler, type StepMessage } from "../src/cloud/queue.js"
import { kick, runStep, LOST_ROUND_MS, type CloudEnv, type CloudState } from "../src/cloud/house.js"
import { FakeComputer } from "../src/computer/computer.js"
import type { AgentAction } from "../src/domain/types.js"
import { fakeBrain } from "./helpers/loop-fakes.js"

type Env = CloudEnv & {
  scheduler: ReturnType<typeof memoryScheduler>
  computer: FakeComputer
  /** How many times the executor chose an action, across all calls. */
  actions: () => number
}

function env(
  actions: AgentAction[] = [{ type: "done", evidence: "plan ready" }] as AgentAction[],
  store: CloudStore = memoryStore(),
): Env {
  const computer = new FakeComputer("/tmp/x")
  computer.text = "plan ready"
  let chosen = 0
  return {
    store,
    scheduler: memoryScheduler(),
    computer,
    makeComputer: async () => computer,
    brain: () => {
      const brain = fakeBrain(actions)
      const next = brain.executor.next.bind(brain.executor)
      brain.executor.next = async (...args: Parameters<typeof next>) => {
        chosen += 1
        return next(...args)
      }
      return brain
    },
    now: () => 1_000,
    actions: () => chosen,
  }
}

const rounds = (e: Env) => e.scheduler.sent.filter((m) => m.kind === "round")
const lastRound = (e: Env) => rounds(e).at(-1) as StepMessage & { delayMs: number }
const twoActions = () =>
  [{ type: "goto", url: "https://example.com" }, { type: "done", evidence: "plan ready" }] as AgentAction[]

describe("cloud house", () => {
  it("a mission sent through the inbox is planned and a round is queued", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    expect(rounds(e)).toEqual([{ kind: "round", roundId: 1, delayMs: 0 }])
    const { events } = await e.store.eventsAfter(0)
    expect(events.map((x) => x.event.type)).toContain("plan")
    const state = await e.store.loadState<CloudState>()
    expect(state?.roundId).toBe(1)
    expect(state?.lastRoundQueuedAt).toBe(1_000)
    expect(state?.loop.roundScheduled).toBe(true)
    expect(state?.conversation.messages.map((m) => m.text)).toContain("check example")
  })

  it("runStep runs one round at a time, saves state, and finishes the mission", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    // Round 1 opens the step's site; round 2 asks the executor, which says done.
    await runStep(e, lastRound(e))
    expect(e.actions()).toBe(0)
    expect((await e.store.loadState<CloudState>())?.loop.mission?.status).toBe("running")
    expect(rounds(e)).toHaveLength(2)
    await runStep(e, lastRound(e))
    expect(e.actions()).toBe(1)
    const state = await e.store.loadState<CloudState>()
    expect(state?.loop.mission?.status).toBe("done")
    expect(state?.loop.roundScheduled).toBe(false)
    expect(state?.lastRoundQueuedAt).toBeNull()
    expect(e.computer.calls).toContain("detach")
    expect(rounds(e)).toHaveLength(2)
  })

  it("when the lock is held, kick leaves the inbox and runStep re-queues itself", async () => {
    const e = env()
    const token = await e.store.lock(60_000)
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    expect(e.scheduler.sent).toEqual([{ kind: "kick", delayMs: 2000 }])
    expect(await e.store.drainInbox()).toEqual([{ type: "mission", text: "x" }])
    await runStep(e, { kind: "round", roundId: 7 })
    expect(e.scheduler.sent.at(-1)).toEqual({ kind: "round", roundId: 7, delayMs: 2000 })
    await e.store.unlock(token!)
  })

  it("a queued kick processes the inbox once the house is free", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await runStep(e, { kind: "kick" })
    expect(rounds(e)).toEqual([{ kind: "round", roundId: 1, delayMs: 0 }])
  })

  it("a chat line during a running mission is processed at the next round", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    await e.store.pushInbox({ type: "steer", text: "also check the price" })
    await runStep(e, lastRound(e))
    const { events } = await e.store.eventsAfter(0)
    expect(events.some((x) => x.event.type === "message" && x.event.text === "also check the price")).toBe(true)
  })

  it("grace check releases the browser after the quiet period", async () => {
    const e = env()
    await kick(e) // saves state with lastActivityMs = 1_000
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...e, now: () => 1_000 + 11 * 60_000 }, { kind: "grace" })
    expect(e.computer.calls).toContain("close")
    // a grace check must not queue another grace check (no endless 10-minute loop)
    expect(e.scheduler.sent.slice(sentBefore).filter((m) => m.kind === "grace")).toEqual([])
  })

  it("a grace check inside the window keeps the browser and queues nothing", async () => {
    const e = env()
    await kick(e)
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...e, now: () => 1_000 + 5 * 60_000 }, { kind: "grace" })
    expect(e.computer.calls).not.toContain("close")
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([])
  })

  it("a grace check that finds the house busy is dropped, not re-queued", async () => {
    const e = env()
    const token = await e.store.lock(60_000)
    await runStep(e, { kind: "grace" })
    expect(e.scheduler.sent).toEqual([])
    await e.store.unlock(token!)
  })

  it("a grace check keeps the browser while a mission is running", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    await runStep({ ...e, now: () => 1_000 + 11 * 60_000 }, { kind: "grace" })
    expect(e.computer.calls).not.toContain("close")
  })

  it("a round saves the screenshot", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    await runStep(e, lastRound(e))
    expect(await e.store.latestScreen()).not.toBeNull()
  })

  it("a duplicate round delivery runs only one round", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    await runStep(e, lastRound(e)) // round 1 opens the site
    const message = lastRound(e)
    expect(message).toMatchObject({ kind: "round", roundId: 2 })
    await runStep(e, message)
    expect(e.actions()).toBe(1)
    expect(rounds(e)).toHaveLength(3)
    const next = lastRound(e)
    expect(next).toMatchObject({ kind: "round", roundId: 3 })
    const { latest } = await e.store.eventsAfter(0)

    await runStep(e, message)
    expect(e.actions()).toBe(1)
    expect(rounds(e)).toHaveLength(3)
    expect((await e.store.eventsAfter(0)).latest).toBe(latest)

    await runStep(e, next)
    expect(e.actions()).toBe(2)
    await runStep(e, next)
    expect(e.actions()).toBe(2)
  })

  it("kick re-queues a round the queue lost", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    expect(rounds(e)).toHaveLength(1)

    // Inside the window: the queued round is still on its way.
    await kick({ ...e, now: () => 1_000 + LOST_ROUND_MS })
    expect(rounds(e)).toHaveLength(1)

    // Past the window: the message is presumed lost; exactly one new round.
    const later = 1_000 + LOST_ROUND_MS + 1
    await kick({ ...e, now: () => later })
    expect(rounds(e)).toEqual([
      { kind: "round", roundId: 1, delayMs: 0 },
      { kind: "round", roundId: 2, delayMs: 0 },
    ])
    const state = await e.store.loadState<CloudState>()
    expect(state?.lastRoundQueuedAt).toBe(later)

    // The old message, if it turns up after all, is stale; the new one runs.
    const { latest } = await e.store.eventsAfter(0)
    await runStep(e, { kind: "round", roundId: 1 })
    expect((await e.store.eventsAfter(0)).latest).toBe(latest)
    expect((await e.store.loadState<CloudState>())?.lastRoundQueuedAt).toBe(later)
    await runStep({ ...e, now: () => later }, { kind: "round", roundId: 2 })
    expect(e.computer.calls).toContain("goto")
    expect(rounds(e)).toHaveLength(3)
  })

  it("kick does not queue a round the loop did not ask for", async () => {
    const e = env()
    await kick(e)
    await kick({ ...e, now: () => 1_000 + 10 * LOST_ROUND_MS })
    expect(rounds(e)).toEqual([])
  })

  it("a lost lock at save time writes no events and queues nothing", async () => {
    const base = memoryStore()
    const store: CloudStore = {
      ...base,
      async saveState(state, token) {
        await base.unlock(token) // the lock expired mid-run
        return base.saveState(state, token)
      },
    }
    const e = env(undefined, store)
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    expect(await e.store.loadState()).toBeNull()
    expect((await e.store.eventsAfter(0)).events).toEqual([])
    expect(await e.store.latestScreen()).toBeNull()
    expect(e.scheduler.sent).toEqual([])
    expect(e.computer.calls).toContain("detach")
  })

  it("detaches the browser before releasing the lock", async () => {
    const base = memoryStore()
    const order: string[] = []
    const e = env(undefined, {
      ...base,
      async unlock(token) {
        order.push("unlock")
        await base.unlock(token)
      },
    })
    const detach = e.computer.detach.bind(e.computer)
    e.computer.detach = async () => {
      order.push("detach")
      await detach()
    }
    await kick(e)
    expect(order).toEqual(["detach", "unlock"])
    expect(await e.store.lock(1_000)).not.toBeNull()
  })
})
