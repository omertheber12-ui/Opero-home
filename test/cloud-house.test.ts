import { afterEach, describe, expect, it, vi } from "vitest"
import { memoryStore, type CloudStore } from "../src/cloud/store.js"
import { memoryScheduler, type StepMessage } from "../src/cloud/queue.js"
import {
  CONVERSATION_MESSAGES_CAP,
  DETACH_TIMEOUT_MS,
  GRACE_RETRY_MS,
  LOST_ROUND_MS,
  RECOVER_THROTTLE_MS,
  RESET_MESSAGE,
  WORK_STATUS_KEY,
  kick,
  recoverIfStale,
  runStep,
  type CloudEnv,
  type CloudState,
} from "../src/cloud/house.js"
import { openChrome } from "../src/computer/playwright-computer.js"
import { GRACE_MS } from "../src/mission-rules.js"
import { MISSION_ABORT_MS, SAVED_LIST_CAP } from "../src/config.js"
import type { AgentAction } from "../src/mission-rules.js"
import { CloudFakeComputer, fakeSessionPort } from "./helpers/cloud-fakes.js"
import { fakeBrain } from "./helpers/loop-fakes.js"

type Env = CloudEnv & {
  scheduler: ReturnType<typeof memoryScheduler>
  computer: CloudFakeComputer
  /** How many times the executor chose an action, across all calls. */
  actions: () => number
}

function env(
  actions: AgentAction[] = [{ type: "done", evidence: "plan ready" }] as AgentAction[],
  store: CloudStore = memoryStore(),
): Env {
  const computer = new CloudFakeComputer("/tmp/x")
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
const graces = (e: Env) => e.scheduler.sent.filter((m) => m.kind === "grace")
const closed = (e: Env) => e.computer.calls.filter((c) => c.startsWith("close"))

/** Change the stored state as the lock holder would. */
async function editState(store: CloudStore, edit: (state: CloudState) => void): Promise<void> {
  const token = (await store.lock(1_000))!
  const state = (await store.loadState<CloudState>())!
  edit(state)
  expect(await store.saveState(state, token)).toBe(true)
  await store.unlock(token)
}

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
    expect(e.scheduler.sent).toEqual([{ kind: "kick", attempt: 1, delayMs: 2000 }])
    expect(await e.store.drainInbox()).toEqual([{ type: "mission", text: "x" }])
    await runStep(e, { kind: "round", roundId: 7 })
    expect(e.scheduler.sent.at(-1)).toEqual({ kind: "round", roundId: 7, attempt: 1, delayMs: 2000 })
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

  it("grace check releases the stored cloud session after the quiet period, without waking", async () => {
    const e = env()
    const f = fakeSessionPort()
    const cloud = { ...e, makeComputer: () => openChrome("/tmp/opero-test-unused", { session: f.port }) }
    await kick(cloud) // saves state with lastActivityMs = 1_000
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...cloud, now: () => 1_000 + 11 * 60_000 }, { kind: "grace" })
    expect(f.storedReleases()).toBe(1)
    expect(f.opens()).toBe(0)
    // a grace check must not queue another grace check (no endless 10-minute loop)
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([])
    expect((await e.store.loadState<CloudState>())?.graceDueAt).toBeNull()
  })

  it("a grace check inside the window keeps the browser and queues nothing", async () => {
    const e = env()
    await kick(e)
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...e, now: () => 1_000 + 5 * 60_000 }, { kind: "grace" })
    expect(closed(e)).toEqual([])
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([])
  })

  it("a grace check that finds the house busy re-queues itself once", async () => {
    const e = env()
    const token = await e.store.lock(60_000)
    await runStep(e, { kind: "grace" })
    expect(e.scheduler.sent).toEqual([{ kind: "grace", retry: true, delayMs: GRACE_RETRY_MS }])
    await runStep(e, { kind: "grace", retry: true })
    expect(e.scheduler.sent).toHaveLength(1)
    await e.store.unlock(token!)
  })

  it("a grace check keeps the browser while a mission is running and re-arms past the abort time", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    const now = 1_000 + 11 * 60_000
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...e, now: () => now }, { kind: "grace" })
    expect(closed(e)).toEqual([])
    const due = 1_000 + MISSION_ABORT_MS + 1000
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([{ kind: "grace", delayMs: due - now }])
    expect((await e.store.loadState<CloudState>())?.graceDueAt).toBe(due)
  })

  it("sends a grace only when none is pending at or after the new deadline", async () => {
    const e = env()
    await kick(e)
    await kick(e) // no new activity: the pending grace covers it
    expect(graces(e)).toEqual([{ kind: "grace", delayMs: GRACE_MS + 1000 }])
    expect((await e.store.loadState<CloudState>())?.graceDueAt).toBe(1_000 + GRACE_MS + 1000)
  })

  it("a grace whose deadline moved later re-arms to the real deadline and does not close", async () => {
    const e = env()
    await kick(e)
    await editState(e.store, (state) => {
      state.lastActivityMs = 300_000 // activity after that grace was queued
    })
    const now = 1_000 + GRACE_MS + 1000
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...e, now: () => now }, { kind: "grace" })
    expect(closed(e)).toEqual([])
    const due = 300_000 + GRACE_MS + 1000
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([{ kind: "grace", delayMs: due - now }])
    expect((await e.store.loadState<CloudState>())?.graceDueAt).toBe(due)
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
      async saveState(state, token, events) {
        await base.unlock(token) // the lock expired mid-run
        return base.saveState(state, token, events)
      },
    }
    const e = env(undefined, store)
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    expect(await e.store.loadState()).toBeNull()
    expect((await e.store.eventsAfter(0)).events).toEqual([])
    expect(await e.store.latestScreen()).toBeNull()
    // Only a kick for the requeued line: no events, no round, no grace.
    expect(e.scheduler.sent).toEqual([{ kind: "kick", delayMs: 2000 }])
    expect(e.computer.calls).toContain("detach")
    expect(await e.store.drainInbox()).toEqual([{ type: "mission", text: "check example" }])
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

  it("user-driving input wakes the browser first and is detached afterwards", async () => {
    const e = env()
    await e.store.pushInbox({ type: "driver", text: "user" })
    await e.store.pushInbox({ type: "click", x: 10, y: 20 })
    await e.store.pushInbox({ type: "type", text: "hi" })
    await kick(e)
    const calls = e.computer.calls
    expect(calls).toContain("pointer:10,20")
    expect(calls).toContain("userType:hi")
    expect(calls.indexOf("wake")).toBeLessThan(calls.indexOf("pointer:10,20"))
    expect(calls.at(-1)).toBe("detach")
    expect(e.computer.awake).toBe(false)
  })

  it("a failed wake replies with the error and skips only that input", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const e = env()
    let wakes = 0
    e.computer.wake = async () => {
      wakes += 1
      if (wakes === 1) throw new Error("no browser today")
      e.computer.awake = true
    }
    await e.store.pushInbox({ type: "driver", text: "user" })
    await e.store.pushInbox({ type: "click", x: 1, y: 1 })
    await e.store.pushInbox({ type: "press", key: "Enter" })
    await kick(e)
    expect(e.computer.calls).not.toContain("pointer:1,1")
    expect(e.computer.calls).toContain("userPress:Enter")
    const { events } = await e.store.eventsAfter(0)
    expect(events.some((x) => x.event.type === "message" && x.event.text === "no browser today")).toBe(true)
    const line = JSON.parse(String(spy.mock.calls.find((c) => String(c[0]).includes("house.wake"))?.[0]))
    expect(line).toMatchObject({ level: "error", where: "house.wake", message: "wake failed", err: "no browser today" })
    spy.mockRestore()
  })

  it("an inbound event that throws is answered and the next event still runs", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const e = env()
    const setDriver = e.computer.setDriver.bind(e.computer)
    e.computer.setDriver = (driver) => {
      if (driver === "user") throw new Error("driver broke")
      setDriver(driver)
    }
    await e.store.pushInbox({ type: "driver", text: "user" })
    await e.store.pushInbox({ type: "vault_list" })
    await expect(kick(e)).resolves.toBeUndefined()
    const { events } = await e.store.eventsAfter(0)
    expect(events.some((x) => x.event.type === "message" && x.event.text === "driver broke")).toBe(true)
    expect(events.map((x) => x.event.type)).toContain("vault")
    const line = JSON.parse(String(spy.mock.calls.find((c) => String(c[0]).includes("house.inbound"))?.[0]))
    expect(line).toMatchObject({
      level: "error",
      where: "house.inbound",
      message: "apply failed",
      err: "driver broke",
      type: "driver",
    })
    spy.mockRestore()
  })

  it("a throw before the save leaves the state, detaches, unlocks, and puts the inbox back in order", async () => {
    const base = memoryStore()
    let failSave = false
    const store: CloudStore = {
      ...base,
      async saveState(state, token, events) {
        if (failSave) throw new Error("redis down")
        return base.saveState(state, token, events)
      },
    }
    const e = env(undefined, store)
    await kick(e)
    const before = await e.store.loadState<CloudState>()
    failSave = true
    await e.store.pushInbox({ type: "mission", text: "one" })
    await e.store.pushInbox({ type: "steer", text: "two" })
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    await expect(kick(e)).rejects.toThrow("redis down")
    const runLog = JSON.parse(String(spy.mock.calls.find((c) => String(c[0]).includes("house.run"))?.[0]))
    expect(runLog).toMatchObject({ level: "error", where: "house.run", message: "house run failed", err: "redis down" })
    spy.mockRestore()
    expect(await e.store.loadState<CloudState>()).toEqual(before)
    expect(e.computer.calls.at(-1)).toBe("detach")
    expect(await e.store.lock(1_000)).not.toBeNull()
    expect(await e.store.drainInbox()).toEqual([
      { type: "mission", text: "one" },
      { type: "steer", text: "two" },
    ])
    expect(e.scheduler.sent.at(-1)).toEqual({ kind: "kick", delayMs: 2000 })
  })

  it("a throw inside supervise blocks the mission instead of failing the round", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    await editState(e.store, (state) => {
      state.status = {
        missionId: state.loop.mission!.id,
        phase: "browsing",
        stepHint: "",
        lastAction: "",
        challenge: false,
        updatedAt: 1_000,
        detail: "",
        stagnantActions: 10,
      }
    })
    e.computer.screenshotForModel = async () => {
      throw new Error("screen gone")
    }
    await expect(runStep(e, lastRound(e))).resolves.toBeUndefined()
    expect((await e.store.loadState<CloudState>())?.loop.mission?.status).toBe("blocked")
  })

  it("recoverIfStale sends one kick for a lost round, then waits out its throttle", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    const sentBefore = e.scheduler.sent.length
    const later = { ...e, now: () => 1_000 + LOST_ROUND_MS + 1 }
    await recoverIfStale(later)
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([{ kind: "kick", delayMs: 0 }])
    await recoverIfStale(later)
    expect(e.scheduler.sent.slice(sentBefore)).toHaveLength(1)
    expect(RECOVER_THROTTLE_MS).toBe(15_000)
  })

  it("recoverIfStale does nothing while the queued round is fresh", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    const sentBefore = e.scheduler.sent.length
    await recoverIfStale(e)
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([])
  })

  it("many lines during a busy round make one kick chain", async () => {
    const e = env()
    const token = await e.store.lock(60_000)
    for (let i = 0; i < 5; i++) {
      await e.store.pushInbox({ type: "steer", text: `line ${i}` })
      await kick(e)
    }
    expect(e.scheduler.sent).toEqual([{ kind: "kick", attempt: 1, delayMs: 2000 }])
    await e.store.unlock(token!)
  })

  it("busy retries back off at 2, 4, 8, then 15 seconds", async () => {
    const e = env()
    const token = await e.store.lock(60_000)
    await runStep(e, { kind: "kick" })
    for (let attempt = 1; attempt <= 5; attempt++) await runStep(e, { kind: "kick", attempt })
    expect(e.scheduler.sent.map((m) => m.delayMs)).toEqual([2000, 4000, 8000, 15000, 15000, 15000])
    expect(e.scheduler.sent.map((m) => (m as { attempt?: number }).attempt)).toEqual([1, 2, 3, 4, 5, 6])
    await runStep(e, { kind: "round", roundId: 0, attempt: 2 })
    expect(e.scheduler.sent.at(-1)).toEqual({ kind: "round", roundId: 0, attempt: 3, delayMs: 8000 })
    await e.store.unlock(token!)
  })

  it("a busy round older than the stored round is dropped", async () => {
    const e = env(twoActions())
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    await editState(e.store, (state) => {
      state.roundId = 5
    })
    const token = await e.store.lock(60_000)
    const sentBefore = e.scheduler.sent.length
    await runStep(e, { kind: "round", roundId: 4 })
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([])
    await runStep(e, { kind: "round", roundId: 5 })
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([{ kind: "round", roundId: 5, attempt: 1, delayMs: 2000 }])
    await e.store.unlock(token!)
  })

  it("a stored state of another version resets the house and says so", async () => {
    const e = env()
    const token = (await e.store.lock(1_000))!
    await e.store.saveState({ v: 2, something: "new" }, token)
    await e.store.unlock(token)
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    const state = await e.store.loadState<CloudState>()
    expect(state?.v).toBe(1)
    expect(state?.loop.mission?.request).toBe("check example")
    const { events } = await e.store.eventsAfter(0)
    expect(events[0].event).toEqual({ type: "message", role: "agent", text: RESET_MESSAGE })
    expect(state?.conversation.messages[0].text).toBe(RESET_MESSAGE)
  })

  it("a loop snapshot that will not restore resets the house instead of poisoning it", async () => {
    const e = env()
    await kick(e)
    await editState(e.store, (state) => {
      ;(state.loop as { v: number }).v = 9
    })
    await kick(e)
    const state = await e.store.loadState<CloudState>()
    expect(state?.loop.v).toBe(1)
    const { events } = await e.store.eventsAfter(0)
    expect(events.some((x) => x.event.text === RESET_MESSAGE)).toBe(true)
  })

  describe("with fake timers", () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it("a detach that hangs gives up after its timeout and still unlocks", async () => {
      vi.useFakeTimers()
      const e = env()
      e.computer.detach = () => new Promise<void>(() => undefined)
      const done = kick(e)
      await vi.advanceTimersByTimeAsync(DETACH_TIMEOUT_MS)
      await done
      expect(await e.store.lock(1_000)).not.toBeNull()
    })
  })

  it("a line sent while a retry chain holds the house is not stranded", async () => {
    const e = env()
    const other = await e.store.lock(60_000) // some other call holds the house
    await e.store.pushInbox({ type: "steer", text: "A" })
    await kick(e) // claims kick-pending, queues a retry
    expect(e.scheduler.sent).toEqual([{ kind: "kick", attempt: 1, delayMs: 2000 }])
    await e.store.unlock(other!)

    // t=2: the retry takes the house and drains A; something holds it again right after.
    await runStep(e, { kind: "kick", attempt: 1 })
    const again = await e.store.lock(60_000)
    // t=2.5: line C, inside the 3 s claim of the chain that just finished.
    await e.store.pushInbox({ type: "steer", text: "C" })
    const sentBefore = e.scheduler.sent.length
    await kick(e)
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([{ kind: "kick", attempt: 1, delayMs: 2000 }])
    await e.store.unlock(again!)
  })

  it("recoverIfStale kicks when lines wait in the inbox", async () => {
    const e = env()
    await kick(e)
    await e.store.pushInbox({ type: "steer", text: "waiting" })
    const sentBefore = e.scheduler.sent.length
    await recoverIfStale(e)
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([{ kind: "kick", delayMs: 0 }])
  })

  it("a brain that throws once leaves the stored state intact", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "keep me" })
    await kick(e)
    const before = await e.store.loadState<CloudState>()
    const brain = e.brain
    let throws = 1
    e.brain = () => {
      if (throws-- > 0) throw new Error("brain offline")
      return brain()
    }
    await e.store.pushInbox({ type: "steer", text: "later" })
    await expect(kick(e)).rejects.toThrow("brain offline")
    expect(await e.store.loadState<CloudState>()).toEqual(before)
    expect(await e.store.drainInbox()).toEqual([{ type: "steer", text: "later" }])
    await kick(e)
    const after = await e.store.loadState<CloudState>()
    expect(after?.loop.mission?.request).toBe("keep me")
    const { events } = await e.store.eventsAfter(0)
    expect(events.some((x) => x.event.text === RESET_MESSAGE)).toBe(false)
  })

  it("a requeue leaves out user input already applied to the browser", async () => {
    const base = memoryStore()
    const store: CloudStore = {
      ...base,
      async saveState(state, token, events) {
        await base.unlock(token) // the lock expired mid-run
        return base.saveState(state, token, events)
      },
    }
    const e = env(undefined, store)
    let wakes = 0
    e.computer.wake = async () => {
      wakes += 1
      if (wakes === 1) throw new Error("not yet")
      e.computer.awake = true
    }
    await e.store.pushInbox({ type: "driver", text: "user" })
    await e.store.pushInbox({ type: "click", x: 1, y: 1 }) // wake fails: not applied
    await e.store.pushInbox({ type: "type", text: "hi" }) // applied
    await kick(e)
    expect(e.computer.calls).toContain("userType:hi")
    expect(await e.store.drainInbox()).toEqual([
      { type: "driver", text: "user" },
      { type: "click", x: 1, y: 1 },
    ])
  })

  it("user driving counts as activity", async () => {
    const e = env()
    await kick(e)
    await e.store.pushInbox({ type: "driver", text: "user" })
    await kick(e)
    await e.store.pushInbox({ type: "click", x: 5, y: 5 })
    await kick({ ...e, now: () => 500_000 })
    const state = await e.store.loadState<CloudState>()
    expect(state?.lastActivityMs).toBe(500_000)
    expect(state?.loop.lastActivityMs).toBe(500_000)
  })

  it("a long mission sends no grace check per round", async () => {
    const actions = [
      ...Array.from({ length: 5 }, () => ({ type: "goto", url: "https://example.com" })),
      { type: "done", evidence: "plan ready" },
    ] as AgentAction[]
    const e = env(actions)
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    expect(graces(e)).toHaveLength(1)
    let now = 1_000
    for (let i = 0; i < 6; i++) {
      now += 10_000
      const at = now
      await runStep({ ...e, now: () => at }, lastRound(e))
    }
    expect(e.actions()).toBeGreaterThanOrEqual(5)
    expect(graces(e)).toHaveLength(1)
  })

  it("the saved state records the seq of the events it wrote", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    const saved = await e.store.loadStateWithSeq<CloudState>()
    const log = await e.store.eventsAfter(0)
    expect(log.events.length).toBeGreaterThan(0)
    expect(saved?.seq).toBe(Math.max(...log.events.map((x) => x.seq)))
  })

  it("keeps the saved conversation bounded", async () => {
    const e = env()
    await kick(e)
    await editState(e.store, (state) => {
      state.conversation.messages = Array.from({ length: CONVERSATION_MESSAGES_CAP + 40 }, (_, i) => ({
        id: `m${i}`,
        role: "user" as const,
        text: `line ${i}`,
        at: i,
      }))
      const mission = state.conversation.missions[0]
      state.conversation.missions = Array.from({ length: SAVED_LIST_CAP + 10 }, (_, i) => ({ ...(mission ?? {}), id: `x${i}` }) as never)
    })
    await e.store.pushInbox({ type: "work_status" })
    await kick(e)
    const state = (await e.store.loadState<CloudState>())!
    expect(state.conversation.messages).toHaveLength(CONVERSATION_MESSAGES_CAP)
    expect(state.conversation.messages.at(-1)?.text).toBe(`line ${CONVERSATION_MESSAGES_CAP + 39}`)
    expect(state.conversation.missions.length).toBeLessThanOrEqual(SAVED_LIST_CAP)
  })

  it("saves the work status where a poll can read it without the state", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    const state = (await e.store.loadState<CloudState>())!
    expect(state.status).not.toBeNull()
    expect(await e.store.get(WORK_STATUS_KEY)).toBe(JSON.stringify(state.status))
  })
})

